import AsyncStorage from '@react-native-async-storage/async-storage';

import { authRepository, useSessionStore } from '@/features/auth/application/sessionStore';
import type { Account } from '@/features/auth/domain/account';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/core/database/client', () => ({ db: {} }));

const account: Account = {
  id: 7, username: 'admin', displayName: 'Admin', createdAt: new Date(0),
};
const sessionKey = 'qualihive.session.account_id';

beforeEach(async () => {
  jest.restoreAllMocks();
  await AsyncStorage.clear();
  useSessionStore.setState({ account: null, loading: false });
});

test('changing a password requires a signed-in account', async () => {
  const change = jest.spyOn(authRepository, 'changePassword');
  await expect(useSessionStore.getState().changePassword('old password', 'new password'))
    .rejects.toMatchObject({ failure: 'notSignedIn' });
  expect(change).not.toHaveBeenCalled();
});

test('password changes use the signed-in account and return its new recovery code', async () => {
  useSessionStore.setState({ account });
  const change = jest.spyOn(authRepository, 'changePassword').mockResolvedValue('new recovery code');
  await expect(useSessionStore.getState().changePassword('old password', 'new password'))
    .resolves.toBe('new recovery code');
  expect(change).toHaveBeenCalledWith(7, 'old password', 'new password');
  expect(useSessionStore.getState().account).toBe(account);
});

test('recovery removes a persisted session and does not sign the operator in', async () => {
  await AsyncStorage.setItem(sessionKey, '7');
  jest.spyOn(authRepository, 'resetPassword').mockResolvedValue('replacement code');
  await expect(useSessionStore.getState().resetPassword('admin', 'saved code', 'new password'))
    .resolves.toBe('replacement code');
  expect(await AsyncStorage.getItem(sessionKey)).toBeNull();
  expect(useSessionStore.getState().account).toBeNull();
});

test('a session-storage failure stops recovery before credentials can be committed', async () => {
  const reset = jest.spyOn(authRepository, 'resetPassword').mockResolvedValue('replacement code');
  jest.spyOn(AsyncStorage, 'removeItem').mockRejectedValueOnce(new Error('Storage unavailable'));
  await expect(useSessionStore.getState().resetPassword('admin', 'saved code', 'new password'))
    .rejects.toThrow('Storage unavailable');
  expect(reset).not.toHaveBeenCalled();
});
