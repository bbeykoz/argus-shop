import { describe, expect, it } from 'vitest';
import { DecryptionError } from '../crypto/pii-crypto.service.js';
import { testEnv } from '../test-env.js';
import { DigitalCrypto } from './digital-crypto.service.js';

const KEY = (n: number) => Buffer.alloc(32, n).toString('base64');

describe('DigitalCrypto', () => {
  const crypto = new DigitalCrypto(testEnv());

  it('şifreler ve çözer; her seferinde farklı şifreli metin', () => {
    const a = crypto.encrypt('TR', 'code:l1', 'AAAA-BBBB');
    const b = crypto.encrypt('TR', 'code:l1', 'AAAA-BBBB');
    expect(a).not.toBe(b);
    expect(a).toMatch(/^d1\.[\w-]{8}\./);
    expect(a).not.toContain('AAAA');
    expect(crypto.decrypt('TR', 'code:l1', a)).toBe('AAAA-BBBB');
  });

  it('başka bağlam veya market anahtarıyla açılmaz; bozuk veri reddedilir', () => {
    const payload = crypto.encrypt('TR', 'code:l1', 'AAAA-BBBB');
    expect(() => crypto.decrypt('TR', 'code:l2', payload)).toThrow(DecryptionError);
    expect(() => crypto.decrypt('BG', 'code:l1', payload)).toThrow(DecryptionError);
    expect(() => crypto.decrypt('TR', 'code:l1', `${payload}x`)).toThrow(DecryptionError);
    expect(() => crypto.decrypt('TR', 'code:l1', 'v1.a.b.c')).toThrow(DecryptionError);
  });

  it('anahtar döndürme: eski anahtarla yazılan, yeni anahtar + PREVIOUS ile okunur', () => {
    const old = new DigitalCrypto(testEnv({ DIGITAL_ENC_KEY_TR: KEY(9) }));
    const payload = old.encrypt('TR', 'account:o1', 'parola');
    const rotated = new DigitalCrypto(
      testEnv({ DIGITAL_ENC_KEY_TR: KEY(10), DIGITAL_ENC_KEY_PREVIOUS_TR: KEY(9) }),
    );
    expect(rotated.decrypt('TR', 'account:o1', payload)).toBe('parola');
    expect(rotated.isStale('TR', payload)).toBe(true);
    expect(rotated.isStale('TR', rotated.encrypt('TR', 'account:o1', 'x'))).toBe(false);
    expect(rotated.rotating('TR')).toBe(true);
    expect(rotated.rotating('BG')).toBe(false);
    expect(rotated.encrypt('TR', 'account:o1', 'x').startsWith(rotated.currentPrefix('TR'))).toBe(
      true,
    );
    expect(() =>
      new DigitalCrypto(testEnv({ DIGITAL_ENC_KEY_TR: KEY(10) })).decrypt(
        'TR',
        'account:o1',
        payload,
      ),
    ).toThrow(DecryptionError);
  });
});
