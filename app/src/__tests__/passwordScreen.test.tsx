import { fireEvent, render, screen } from '@testing-library/react-native';

import { AuthError } from '@/features/auth/domain/account';
import { ChangePasswordScreen, ForgotPasswordScreen } from '@/features/auth/presentation/PasswordScreen';

const mockChangePassword = jest.fn();
const mockResetPassword = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();
const code = 'ABCD-1234-5678-90AB-CDEF-1234-5678-90AB';

jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('expo-router', () => ({ useRouter: () => ({ back: mockBack, replace: mockReplace }) }));
jest.mock('@/core/components/Icon', () => ({ Icon: () => null }));
jest.mock('@/features/auth/application/sessionStore', () => ({
  useSessionStore: (select: (state: object) => unknown) => select({
    changePassword: mockChangePassword,
    resetPassword: mockResetPassword,
  }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockChangePassword.mockReset();
  mockResetPassword.mockReset();
  mockChangePassword.mockResolvedValue(code);
  mockResetPassword.mockResolvedValue(code);
});

async function enterPasswords(password = 'new password', confirmation = password) {
  await fireEvent.changeText(screen.getByLabelText('New password'), password);
  await fireEvent.changeText(screen.getByLabelText('Confirm new password'), confirmation);
}

test('changing passwords requires the current password and matching confirmation', async () => {
  await render(<ChangePasswordScreen />);
  await enterPasswords('new password', 'different password');
  await fireEvent.press(screen.getByRole('button', { name: 'Change password' }));
  expect(screen.getByText('Enter your current password.')).toBeTruthy();
  expect(screen.getByText('Passwords do not match.')).toBeTruthy();
  expect(mockChangePassword).not.toHaveBeenCalled();
});

test('successful change shows the recovery code until the operator acknowledges saving it', async () => {
  await render(<ChangePasswordScreen />);
  await fireEvent.changeText(screen.getByLabelText('Current password'), '123456');
  await enterPasswords();
  await fireEvent.press(screen.getByRole('button', { name: 'Change password' }));
  expect(mockChangePassword).toHaveBeenCalledWith('123456', 'new password');
  expect(await screen.findByText(code)).toBeTruthy();
  expect(mockBack).not.toHaveBeenCalled();
  expect(screen.queryByLabelText('Current password')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: "I've saved my recovery code" }));
  expect(mockBack).toHaveBeenCalledTimes(1);
});

test('incorrect current passwords show a useful error and keep the form open', async () => {
  mockChangePassword.mockRejectedValue(new AuthError('wrongCurrentPassword'));
  await render(<ChangePasswordScreen />);
  await fireEvent.changeText(screen.getByLabelText('Current password'), 'wrong');
  await enterPasswords();
  await fireEvent.press(screen.getByRole('button', { name: 'Change password' }));
  expect(await screen.findByText('Your current password is incorrect.')).toBeTruthy();
  expect(screen.queryByText(code)).toBeNull();
});

test('forgot password resets using the saved code and returns to sign in after acknowledgment', async () => {
  await render(<ForgotPasswordScreen />);
  await fireEvent.changeText(screen.getByLabelText('Recovery code'), 'saved recovery code');
  await enterPasswords();
  await fireEvent.press(screen.getByRole('button', { name: 'Reset password' }));
  expect(mockResetPassword).toHaveBeenCalledWith('admin', 'saved recovery code', 'new password');
  expect(await screen.findByText(code)).toBeTruthy();
  expect(mockReplace).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: "I've saved my code" }));
  expect(mockReplace).toHaveBeenCalledWith('/sign-in');
});

test('invalid recovery codes leave the reset form available to retry', async () => {
  mockResetPassword.mockRejectedValue(new AuthError('invalidRecoveryCode'));
  await render(<ForgotPasswordScreen />);
  await fireEvent.changeText(screen.getByLabelText('Recovery code'), 'invalid');
  await enterPasswords();
  await fireEvent.press(screen.getByRole('button', { name: 'Reset password' }));
  expect(await screen.findByText('Incorrect username or recovery code.')).toBeTruthy();
  expect(screen.getByLabelText('Recovery code')).toBeTruthy();
  expect(mockReplace).not.toHaveBeenCalled();
});
