/**
 * The operator's account.
 *
 * The app has one local admin account. Its password and recovery code are
 * stored as hashes in SQLite alongside the profile and batch records.
 */
export const ADMIN_USERNAME = 'admin';
/** Only used to provision a fresh installation, never as a fallback password. */
export const ADMIN_PASSWORD = '123456';

export const PASSWORD_HELP = 'Use 8–128 characters, including at least one non-space character.';

export function newPasswordError(password: string): string | null {
  return password.length < 8 || password.length > 128 || password.trim().length === 0
    ? PASSWORD_HELP
    : null;
}

export interface Account {
  readonly id: number;
  /** Lower-cased login handle. Unique across the device. */
  readonly username: string;
  readonly displayName: string;
  readonly farmName?: string | null;
  readonly email?: string | null;
  readonly createdAt: Date;
  readonly lastLoginAt?: Date | null;
}

/** Initials for the avatar, e.g. `HK` for "Honey Ko". */
export function accountInitials(account: Account): string {
  const parts = account.displayName
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0);
  if (parts.length === 0) {
    return account.username.length === 0 ? '?' : account.username[0].toUpperCase();
  }
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export type AuthFailure =
  | 'wrongCredentials'
  | 'wrongCurrentPassword'
  | 'invalidRecoveryCode'
  | 'weakPassword'
  | 'samePassword'
  | 'notSignedIn';

export function authFailureMessage(failure: AuthFailure): string {
  switch (failure) {
    case 'wrongCredentials':
      return 'Incorrect username or password.';
    case 'wrongCurrentPassword':
      return 'Your current password is incorrect.';
    case 'invalidRecoveryCode':
      return 'Incorrect username or recovery code.';
    case 'weakPassword':
      return PASSWORD_HELP;
    case 'samePassword':
      return 'Choose a password different from your current password.';
    case 'notSignedIn':
      return 'Sign in to change your password.';
  }
}

/** Raised by the auth repository so the UI can show [authFailureMessage]. */
export class AuthError extends Error {
  readonly failure: AuthFailure;

  constructor(failure: AuthFailure) {
    super(authFailureMessage(failure));
    this.name = 'AuthError';
    this.failure = failure;
  }
}
