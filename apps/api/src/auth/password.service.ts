import { Injectable } from '@nestjs/common';
import { argon2id, hash, needsRehash, verify } from 'argon2';

/** OWASP Password Storage Cheat Sheet önerisi: argon2id, 19 MiB bellek, 2 tur, 1 iş parçacığı. */
export const ARGON2_OPTIONS = {
  type: argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

/** Parola uzunluk sınırları (NIST SP 800-63B: karmaşıklık kuralı değil uzunluk). */
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

@Injectable()
export class PasswordService {
  private dummyHash: Promise<string> | undefined;

  hash(password: string): Promise<string> {
    return hash(password, ARGON2_OPTIONS);
  }

  async verify(passwordHash: string, password: string): Promise<boolean> {
    try {
      return await verify(passwordHash, password);
    } catch {
      return false;
    }
  }

  /**
   * Kullanıcı bulunamadığında da aynı süreyi harcamak için sahte doğrulama. Böylece yanıt
   * süresinden e-postanın kayıtlı olup olmadığı anlaşılmaz.
   */
  async verifyDummy(password: string): Promise<false> {
    this.dummyHash ??= this.hash('argus-dummy-password-never-matches');
    await this.verify(await this.dummyHash, password);
    return false;
  }

  /** Parametreler güçlendirildiyse girişte yeniden özetlemek için. */
  needsRehash(passwordHash: string): boolean {
    return needsRehash(passwordHash, ARGON2_OPTIONS);
  }
}
