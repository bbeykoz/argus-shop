import { randomInt } from 'node:crypto';

/** Karıştırılabilir karakterler (0/o, 1/l/i) çıkarılmış alfabe. */
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
export const RECOVERY_CODE_COUNT = 10;

/** `abcde-23456` biçiminde 10 yedek kod (her biri ~49 bit). */
export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT): string[] {
  return Array.from({ length: count }, () => {
    const chars = Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
    return `${chars.slice(0, 5)}-${chars.slice(5)}`;
  });
}

/** Kullanıcı girdisini karşılaştırma biçimine getirir: boşluk/tire yok, küçük harf. */
export function normalizeRecoveryCode(input: string): string {
  return input.replace(/[\s-]/g, '').toLowerCase();
}
