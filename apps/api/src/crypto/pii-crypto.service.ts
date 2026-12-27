import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import type { Market } from '@argus/types';
import { Inject, Injectable } from '@nestjs/common';
import { ENV, perMarket, type Env } from '../config/env.js';

const VERSION = 'v1';
const IV_BYTES = 12;
const TAG_BYTES = 16;

/** Özet alanları: aynı değer farklı alanlarda farklı özet üretir (alanlar arası eşleştirme yok). */
export type HashPurpose =
  | 'email'
  | 'phone'
  | 'ip'
  | 'device'
  | 'login'
  | 'otp'
  | 'recovery'
  | 'nationalId'
  | 'iban'
  | 'taxId'
  | 'pushToken'
  | 'handover'
  | 'digitalCode'
  | 'social'
  | 'unsubscribe';

export class DecryptionError extends Error {
  constructor() {
    super('Şifreli veri çözülemedi');
    this.name = 'DecryptionError';
  }
}

/**
 * Kişisel veri şifreleme (CLAUDE.md 1.4 KVKK, 6.5 GDPR). Her marketin kendi anahtarı vardır
 * (ADR-0005).
 *
 * - `encrypt` / `decrypt`: AES-256-GCM, rastgele 96 bit IV. Market, ek doğrulanmış veri (AAD)
 *   olarak bağlanır; bir marketin şifreli verisi diğer marketin anahtarıyla açılamaz.
 *   Biçim: `v1.<iv>.<şifreli>.<etiket>` (base64url). Sürüm öneki anahtar döndürmeye hazırlıktır.
 * - `hash`: HMAC-SHA256 kör dizin (blind index). Eşitlik araması ve benzersizlik için; geri
 *   çevrilemez.
 */
@Injectable()
export class PiiCrypto {
  constructor(@Inject(ENV) private readonly env: Env) {}

  encrypt(market: Market, plaintext: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', perMarket(this.env, 'PII_ENC_KEY', market), iv);
    cipher.setAAD(Buffer.from(market));
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    return [VERSION, iv, encrypted, cipher.getAuthTag()]
      .map((part) => (typeof part === 'string' ? part : part.toString('base64url')))
      .join('.');
  }

  decrypt(market: Market, payload: string): string {
    const [version, iv, encrypted, tag, ...rest] = payload.split('.');
    if (version !== VERSION || !iv || encrypted === undefined || !tag || rest.length > 0) {
      throw new DecryptionError();
    }
    try {
      const decipher = createDecipheriv(
        'aes-256-gcm',
        perMarket(this.env, 'PII_ENC_KEY', market),
        Buffer.from(iv, 'base64url'),
        { authTagLength: TAG_BYTES },
      );
      decipher.setAAD(Buffer.from(market));
      decipher.setAuthTag(Buffer.from(tag, 'base64url'));
      return Buffer.concat([
        decipher.update(Buffer.from(encrypted, 'base64url')),
        decipher.final(),
      ]).toString('utf8');
    } catch {
      throw new DecryptionError();
    }
  }

  hash(market: Market, purpose: HashPurpose, value: string): string {
    return createHmac('sha256', perMarket(this.env, 'PII_HMAC_KEY', market))
      .update(`${purpose}:${value}`)
      .digest('base64url');
  }
}
