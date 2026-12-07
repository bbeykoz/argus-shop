import { testEnv } from '../test-env.js';
import { normalizeEmail } from './normalize.js';
import { DecryptionError, PiiCrypto } from './pii-crypto.service.js';

const crypto = new PiiCrypto(testEnv());

describe('PiiCrypto', () => {
  it('şifreler ve çözer; her seferinde farklı şifreli metin üretir', () => {
    const a = crypto.encrypt('TR', 'ayşe@örnek.com');
    const b = crypto.encrypt('TR', 'ayşe@örnek.com');
    expect(a).not.toBe(b);
    expect(a).toMatch(/^v1\.[\w-]+\.[\w-]+\.[\w-]+$/);
    expect(crypto.decrypt('TR', a)).toBe('ayşe@örnek.com');
  });

  it('başka marketin anahtarıyla çözülemez', () => {
    const encrypted = crypto.encrypt('BG', 'иван@пример.bg');
    expect(() => crypto.decrypt('TR', encrypted)).toThrow(DecryptionError);
  });

  it('değiştirilmiş veya bozuk veriyi reddeder', () => {
    const [v, iv, data, tag] = crypto.encrypt('TR', 'gizli').split('.');
    const flipped = `${data!.startsWith('A') ? 'B' : 'A'}${data!.slice(1)}`;
    expect(() => crypto.decrypt('TR', [v, iv, flipped, tag].join('.'))).toThrow(DecryptionError);
    for (const bad of ['', 'v1', 'v2.a.b.c', 'v1.a.b.c.d', `v1.${iv}.${data}.`]) {
      expect(() => crypto.decrypt('TR', bad)).toThrow(DecryptionError);
    }
  });

  it('boş metni de şifreler', () => {
    expect(crypto.decrypt('TR', crypto.encrypt('TR', ''))).toBe('');
  });

  it('özet deterministik; market ve amaç ayrı özet üretir', () => {
    const tr = crypto.hash('TR', 'email', 'a@b.c');
    expect(crypto.hash('TR', 'email', 'a@b.c')).toBe(tr);
    expect(crypto.hash('BG', 'email', 'a@b.c')).not.toBe(tr);
    expect(crypto.hash('TR', 'phone', 'a@b.c')).not.toBe(tr);
    expect(tr).toMatch(/^[\w-]{43}$/);
  });
});

describe('normalizeEmail', () => {
  it('kırpar, küçültür ve NFC biçimine getirir', () => {
    expect(normalizeEmail('  Ali.Veli@Example.COM ')).toBe('ali.veli@example.com');
    expect(normalizeEmail('é@x.com')).toBe('é@x.com');
  });
});
