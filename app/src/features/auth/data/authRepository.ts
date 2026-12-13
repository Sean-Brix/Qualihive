import { and, eq } from 'drizzle-orm';

import type { AppDatabase } from '@/core/database/client';
import { accounts, type AccountRow } from '@/core/database/schema';

import { ADMIN_PASSWORD, ADMIN_USERNAME, AuthError, newPasswordError, type Account } from '../domain/account';
import { hashPassword, verifyPassword } from './passwordHasher';
import { generateRecoveryCode, normalizeRecoveryCode } from './recoveryCode';

export interface AuthRepository {
  /** Verifies the persisted password, provisioning the admin only on first use. */
  signIn(username: string, password: string, now?: Date): Promise<Account>;
  /** Returns a new recovery code that must be saved by the operator. */
  changePassword(accountId: number, currentPassword: string, newPassword: string): Promise<string>;
  /** Consumes the saved code and returns its replacement. Does not sign in. */
  resetPassword(username: string, recoveryCode: string, newPassword: string): Promise<string>;
  findById(id: number): Promise<Account | null>;
  updateProfile(
    account: Account,
    changes: { displayName?: string; farmName?: string; email?: string },
  ): Promise<Account>;
}

const orNull = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim();
  return trimmed == null || trimmed.length === 0 ? null : trimmed;
};

export function accountFromRow(row: AccountRow): Account {
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    farmName: row.farmName,
    email: row.email,
    createdAt: row.createdAt,
    lastLoginAt: row.lastLoginAt,
  };
}

/**
 * Sign-in and profile edits for the single admin account.
 *
 * The default credentials provision a fresh installation. Once the row exists,
 * only its persisted password is accepted. Password and recovery changes are
 * written together so a recovery code can only be consumed once.
 */
export class DrizzleAuthRepository implements AuthRepository {
  constructor(private readonly db: AppDatabase) {}

  private async findRowByUsername(username: string): Promise<AccountRow | null> {
    const [row] = await this.db
      .select()
      .from(accounts)
      .where(eq(accounts.username, username.toLowerCase()))
      .limit(1);
    return row ?? null;
  }

  private async findRowById(id: number): Promise<AccountRow | null> {
    const [row] = await this.db.select().from(accounts).where(eq(accounts.id, id)).limit(1);
    return row ?? null;
  }

  private async createAdminRow(now: Date): Promise<AccountRow> {
    const digest = await hashPassword(ADMIN_PASSWORD);
    const [row] = await this.db
      .insert(accounts)
      .values({
        username: ADMIN_USERNAME,
        displayName: 'Admin',
        passwordHash: digest.hash,
        passwordSalt: digest.salt,
        hashIterations: digest.iterations,
        createdAt: now,
        lastLoginAt: now,
      })
      .onConflictDoNothing()
      .returning();
    return row ?? (await this.findRowByUsername(ADMIN_USERNAME))!;
  }

  async signIn(username: string, password: string, now: Date = new Date()): Promise<Account> {
    if (username.trim().toLowerCase() !== ADMIN_USERNAME) {
      throw new AuthError('wrongCredentials');
    }

    let row = await this.findRowByUsername(ADMIN_USERNAME);
    if (!row && password === ADMIN_PASSWORD) row = await this.createAdminRow(now);
    if (!row || !(await verifyPassword(password, {
      hash: row.passwordHash, salt: row.passwordSalt, iterations: row.hashIterations,
    }))) {
      throw new AuthError('wrongCredentials');
    }
    const [signedIn] = await this.db.update(accounts).set({ lastLoginAt: now }).where(and(
      eq(accounts.id, row.id), eq(accounts.passwordHash, row.passwordHash),
    )).returning({ id: accounts.id });
    if (!signedIn) throw new AuthError('wrongCredentials');
    return { ...accountFromRow(row), lastLoginAt: now };
  }

  async changePassword(accountId: number, currentPassword: string, newPassword: string): Promise<string> {
    const row = await this.findRowById(accountId);
    if (!row || row.username !== ADMIN_USERNAME) throw new AuthError('notSignedIn');
    if (!(await verifyPassword(currentPassword, {
      hash: row.passwordHash, salt: row.passwordSalt, iterations: row.hashIterations,
    }))) throw new AuthError('wrongCurrentPassword');
    if (newPasswordError(newPassword)) throw new AuthError('weakPassword');
    if (currentPassword === newPassword) throw new AuthError('samePassword');

    return this.replaceCredentials(row, newPassword, false);
  }

  async resetPassword(username: string, recoveryCode: string, newPassword: string): Promise<string> {
    const code = normalizeRecoveryCode(recoveryCode);
    const row = username.trim().toLowerCase() === ADMIN_USERNAME
      ? await this.findRowByUsername(ADMIN_USERNAME) : null;
    if (!row || !row.recoveryHash || !row.recoverySalt || !row.recoveryIterations ||
      !/^[A-F0-9]{32}$/.test(code) || !(await verifyPassword(code, {
        hash: row.recoveryHash, salt: row.recoverySalt, iterations: row.recoveryIterations,
      }))) throw new AuthError('invalidRecoveryCode');
    if (newPasswordError(newPassword)) throw new AuthError('weakPassword');
    if (await verifyPassword(newPassword, {
      hash: row.passwordHash, salt: row.passwordSalt, iterations: row.hashIterations,
    })) throw new AuthError('samePassword');

    return this.replaceCredentials(row, newPassword, true);
  }

  private async replaceCredentials(row: AccountRow, password: string, recovering: boolean): Promise<string> {
    const recoveryCode = generateRecoveryCode();
    const digest = await hashPassword(password);
    const recovery = await hashPassword(normalizeRecoveryCode(recoveryCode));
    // Compare-and-swap prevents concurrent attempts from reusing old credentials.
    const [updated] = await this.db.update(accounts).set({
      passwordHash: digest.hash,
      passwordSalt: digest.salt,
      hashIterations: digest.iterations,
      recoveryHash: recovery.hash,
      recoverySalt: recovery.salt,
      recoveryIterations: recovery.iterations,
    }).where(and(
      eq(accounts.id, row.id),
      eq(accounts.passwordHash, row.passwordHash),
      recovering ? eq(accounts.recoveryHash, row.recoveryHash!) : undefined,
    )).returning({ id: accounts.id });
    if (!updated) throw new AuthError(recovering ? 'invalidRecoveryCode' : 'wrongCurrentPassword');
    return recoveryCode;
  }

  async findById(id: number): Promise<Account | null> {
    const row = await this.findRowById(id);
    return row ? accountFromRow(row) : null;
  }

  async updateProfile(
    account: Account,
    changes: { displayName?: string; farmName?: string; email?: string },
  ): Promise<Account> {
    const updated: Account = {
      ...account,
      displayName: changes.displayName?.trim() ?? account.displayName,
      farmName: changes.farmName?.trim() ?? account.farmName,
      email: changes.email?.trim() ?? account.email,
    };

    await this.db
      .update(accounts)
      .set({
        displayName: updated.displayName,
        farmName: orNull(updated.farmName),
        email: orNull(updated.email),
      })
      .where(eq(accounts.id, account.id));

    return updated;
  }
}
