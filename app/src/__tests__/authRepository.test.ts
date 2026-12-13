/// <reference types="node" />

import { randomBytes as mockRandomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/sqlite-proxy';

import type { AppDatabase } from '@/core/database/client';
import * as schema from '@/core/database/schema';
import { DrizzleAuthRepository } from '@/features/auth/data/authRepository';
import { hashPassword } from '@/features/auth/data/passwordHasher';
import { normalizeRecoveryCode } from '@/features/auth/data/recoveryCode';

jest.mock('expo-crypto', () => ({
  getRandomBytes: (count: number) => new Uint8Array(mockRandomBytes(count)),
}));

// Exercise the repository's actual SQL against SQLite, without a phone bridge.
function repository(sqlite: DatabaseSync) {
  const db = drizzle(async (sql, params, method) => {
    const statement = sqlite.prepare(sql);
    if (method === 'run') {
      statement.run(...params);
      return { rows: [] };
    }
    const rows = statement.all(...params).map((row) => Object.values(row));
    return { rows: method === 'get' ? rows[0] : rows };
  }, { schema });
  return new DrizzleAuthRepository(db as unknown as AppDatabase);
}

const migration = (name: string) => readFileSync(join(process.cwd(), 'drizzle', name), 'utf8');
let sqlite: DatabaseSync;
let auth: DrizzleAuthRepository;

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:');
  sqlite.exec(migration('0000_initial.sql'));
  sqlite.exec(migration('0001_drop_moisture.sql'));
  sqlite.exec(migration('0002_password_recovery.sql'));
  auth = repository(sqlite);
});

afterEach(() => sqlite.close());

test('only the initial credentials can provision an installation', async () => {
  await expect(auth.signIn('admin', 'incorrect')).rejects.toMatchObject({ failure: 'wrongCredentials' });
  await expect(auth.signIn('other', '123456')).rejects.toMatchObject({ failure: 'wrongCredentials' });
  expect(sqlite.prepare('select count(*) as count from accounts').get()?.count).toBe(0);
  expect(await auth.signIn(' ADMIN ', '123456')).toMatchObject({ username: 'admin' });
});

test('a changed password survives repository recreation and the default no longer works', async () => {
  const account = await auth.signIn('admin', '123456');
  await auth.updateProfile(account, { displayName: 'Honey Ko', farmName: 'Bee Farm' });
  const code = await auth.changePassword(account.id, '123456', 'new honey password');
  const reopened = repository(sqlite);
  await expect(reopened.signIn('admin', '123456')).rejects.toMatchObject({ failure: 'wrongCredentials' });
  expect(await reopened.signIn('admin', 'new honey password')).toMatchObject({
    id: account.id, displayName: 'Honey Ko', farmName: 'Bee Farm',
  });
  const stored = JSON.stringify(sqlite.prepare('select * from accounts').get());
  expect(stored).not.toContain('new honey password');
  expect(stored).not.toContain(normalizeRecoveryCode(code));
  expect(code).toMatch(/^(?:[A-F0-9]{4}-){7}[A-F0-9]{4}$/);
});

test('incorrect current passwords cannot change credentials', async () => {
  const account = await auth.signIn('admin', '123456');
  await expect(auth.changePassword(account.id, 'wrong', 'new password')).rejects.toMatchObject({
    failure: 'wrongCurrentPassword',
  });
  await expect(auth.signIn('admin', '123456')).resolves.toMatchObject({ id: account.id });
});

test.each(['short', '        ', 'x'.repeat(129)])('invalid new passwords are rejected', async (password) => {
  const account = await auth.signIn('admin', '123456');
  await expect(auth.changePassword(account.id, '123456', password)).rejects.toMatchObject({ failure: 'weakPassword' });
  await expect(auth.signIn('admin', '123456')).resolves.toBeDefined();
});

test('recovery needs a saved code and never falls back to the initial password', async () => {
  const account = await auth.signIn('admin', '123456');
  await expect(auth.resetPassword('admin', '123456', 'new password')).rejects.toMatchObject({ failure: 'invalidRecoveryCode' });
  const code = await auth.changePassword(account.id, '123456', 'new password');
  await expect(auth.resetPassword('other', code, 'another password')).rejects.toMatchObject({ failure: 'invalidRecoveryCode' });
  await expect(auth.resetPassword('admin', '0'.repeat(32), 'another password')).rejects.toMatchObject({ failure: 'invalidRecoveryCode' });
  await expect(auth.signIn('admin', 'new password')).resolves.toBeDefined();
});

test('recovery accepts pasted code formatting, rotates the code and rejects reuse', async () => {
  const account = await auth.signIn('admin', '123456');
  const code = await auth.changePassword(account.id, '123456', 'new password');
  const replacement = await auth.resetPassword(' ADMIN ', ` ${code.toLowerCase().replace(/-/g, ' ')}\n`, 'reset password');
  await expect(auth.signIn('admin', 'new password')).rejects.toMatchObject({ failure: 'wrongCredentials' });
  await expect(auth.signIn('admin', '123456')).rejects.toMatchObject({ failure: 'wrongCredentials' });
  await expect(auth.signIn('admin', 'reset password')).resolves.toMatchObject({ id: account.id });
  await expect(auth.resetPassword('admin', code, 'another password')).rejects.toMatchObject({ failure: 'invalidRecoveryCode' });
  await expect(auth.resetPassword('admin', replacement, 'another password')).resolves.toMatch(/-/);
});

test('a rejected reset leaves the recovery code usable and rejects password reuse', async () => {
  const account = await auth.signIn('admin', '123456');
  const code = await auth.changePassword(account.id, '123456', 'new password');
  await expect(auth.changePassword(account.id, 'new password', 'new password')).rejects.toMatchObject({ failure: 'samePassword' });
  await expect(auth.resetPassword('admin', code, 'short')).rejects.toMatchObject({ failure: 'weakPassword' });
  await expect(auth.resetPassword('admin', code, 'new password')).rejects.toMatchObject({ failure: 'samePassword' });
  await expect(auth.resetPassword('admin', code, 'reset password')).resolves.toBeDefined();
});

test('a password change invalidates the previous recovery code', async () => {
  const account = await auth.signIn('admin', '123456');
  const oldCode = await auth.changePassword(account.id, '123456', 'new password');
  const newCode = await auth.changePassword(account.id, 'new password', 'next password');
  await expect(auth.resetPassword('admin', oldCode, 'reset password')).rejects.toMatchObject({ failure: 'invalidRecoveryCode' });
  await expect(auth.resetPassword('admin', newCode, 'reset password')).resolves.toBeDefined();
});

test('concurrent reset attempts cannot consume the same code twice', async () => {
  const account = await auth.signIn('admin', '123456');
  const code = await auth.changePassword(account.id, '123456', 'new password');
  const results = await Promise.allSettled([
    auth.resetPassword('admin', code, 'reset password one'),
    auth.resetPassword('admin', code, 'reset password two'),
  ]);
  expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
});

test('the migration preserves existing credentials, profiles and batch records', async () => {
  const existing = new DatabaseSync(':memory:');
  try {
    existing.exec(migration('0000_initial.sql'));
    existing.exec(migration('0001_drop_moisture.sql'));
    const digest = await hashPassword('existing password', 100);
    existing.prepare(`insert into accounts
      (username, display_name, password_hash, password_salt, hash_iterations, created_at)
      values (?, ?, ?, ?, ?, ?)`).run('admin', 'Existing operator', digest.hash, digest.salt, digest.iterations, 1000);
    existing.prepare('insert into batches (code, started_at) values (?, ?)').run('QH-existing', 1000);
    existing.exec(migration('0002_password_recovery.sql'));
    const upgraded = repository(existing);
    const account = await upgraded.signIn('admin', 'existing password');
    expect(account.displayName).toBe('Existing operator');
    await expect(upgraded.signIn('admin', '123456')).rejects.toMatchObject({ failure: 'wrongCredentials' });
    await upgraded.changePassword(account.id, 'existing password', 'upgraded password');
    expect(existing.prepare('select code from batches').get()?.code).toBe('QH-existing');
  } finally {
    existing.close();
  }
});
