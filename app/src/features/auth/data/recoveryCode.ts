import * as Crypto from 'expo-crypto';

/** 128 random bits, grouped for writing down. Only its digest is persisted. */
export function generateRecoveryCode(): string {
  const hex = Array.from(Crypto.getRandomBytes(16), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('').toUpperCase();
  return hex.match(/.{4}/g)!.join('-');
}

export function normalizeRecoveryCode(code: string): string {
  return code.replace(/[\s-]/g, '').toUpperCase();
}
