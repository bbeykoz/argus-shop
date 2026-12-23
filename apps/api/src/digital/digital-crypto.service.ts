import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import type { Market } from '@argus/types';
import { Inject, Injectable } from '@nestjs/common';
import { ENV, perMarket, type Env } from '../config/env.js';
import { DecryptionError } from '../crypto/pii-crypto.service.js';

const VERSION = 'd1';
const IV_BYTES = 12;
const TAG_BYTES = 16;

/** Şifreli verinin bağlamı: aynı metin başka bağlamda (ör. başka ilan) açılamaz. */
export type DigitalContext = `code:${string}` | `account:${string}`;

/** Anahtar kimliği: anahtarın SHA-256 özetinin ilk 8 karakteri (anahtarın kendisi değil). */
const keyId = (key: Buffer) => createHash('sha256').update(key).digest('base64url').slice(0, 8);

/**
 * Dijital kod ve hesap bilgisi şifreleme (Faz 6, ADR-0037). Kişisel veri anahtarından ayrı,
 * market başına anahtar; AES-256-GCM, rastgele 96 bit IV. Market ve bağlam (ilan veya sipariş)
 * ek doğrulanmış veridir. Biçim: `d1.<anahtar kimliği>.<iv>.<şifreli>.<etiket>`. Anahtar
 * döndürmede yeni anahtarla yazılır; eski anahtar (`DIGITAL_ENC_KEY_PREVIOUS_*`) okumada denenir.
 */
@Injectable()
export class DigitalCrypto {
  constructor(@Inject(ENV) private readonly env: Env) {}

  encrypt(market: Market, context: DigitalContext, plaintext: string): string {
    const key = perMarket(this.env, 'DIGITAL_ENC_KEY', market);
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from(`${market}:${context}`));
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    return [VERSION, keyId(key), iv, encrypted, cipher.getAuthTag()]
      .map((part) => (typeof part === 'string' ? part : part.toString('base64url')))
      .join('.');
  }

  decrypt(market: Market, context: DigitalContext, payload: string): string {
    const [version, kid, iv, encrypted, tag, ...rest] = payload.split('.');
    if (version !== VERSION || !kid || !iv || encrypted === undefined || !tag || rest.length) {
      throw new DecryptionError();
    }
    const key = this.keys(market).find((k) => keyId(k) === kid);
    if (!key) throw new DecryptionError();
    try {
      const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'), {
        authTagLength: TAG_BYTES,
      });
      decipher.setAAD(Buffer.from(`${market}:${context}`));
      decipher.setAuthTag(Buffer.from(tag, 'base64url'));
      return Buffer.concat([
        decipher.update(Buffer.from(encrypted, 'base64url')),
        decipher.final(),
      ]).toString('utf8');
    } catch {
      throw new DecryptionError();
    }
  }

  /** Eski anahtarla yazılmış mı (döndürme sonrası yeniden şifreleme işi için). */
  isStale(market: Market, payload: string): boolean {
    return !payload.startsWith(this.currentPrefix(market));
  }

  /** Güncel anahtarla yazılmış verinin öneki; eski kayıtlar veritabanında bununla bulunur. */
  currentPrefix(market: Market): string {
    return `${VERSION}.${keyId(perMarket(this.env, 'DIGITAL_ENC_KEY', market))}.`;
  }

  /** Döndürme sürüyor mu: eski anahtar tanımlıysa yeniden şifrelenecek kayıt olabilir. */
  rotating(market: Market): boolean {
    return Boolean(perMarket(this.env, 'DIGITAL_ENC_KEY_PREVIOUS', market));
  }

  private keys(market: Market): Buffer[] {
    const previous = perMarket(this.env, 'DIGITAL_ENC_KEY_PREVIOUS', market);
    return [perMarket(this.env, 'DIGITAL_ENC_KEY', market), ...(previous ? [previous] : [])];
  }
}
