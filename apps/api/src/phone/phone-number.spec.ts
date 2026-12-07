import { normalizeMobile } from './phone-number.js';

describe('normalizeMobile', () => {
  it('TR ve BG cep numaralarını E.164 biçimine çevirir', () => {
    expect(normalizeMobile('0532 123 45 67', 'TR')).toBe('+905321234567');
    expect(normalizeMobile('+90 (532) 123-4567', 'BG')).toBe('+905321234567');
    expect(normalizeMobile('0888 123 456', 'BG')).toBe('+359888123456');
    expect(normalizeMobile('+359 88 812 3456', 'TR')).toBe('+359888123456');
  });

  it('sabit hat, geçersiz ve izinli olmayan ülke numaralarını reddeder', () => {
    expect(normalizeMobile('0212 123 45 67', 'TR')).toBeUndefined();
    expect(normalizeMobile('12345', 'TR')).toBeUndefined();
    expect(normalizeMobile('+49 1512 3456789', 'TR')).toBeUndefined();
    expect(normalizeMobile('', 'TR')).toBeUndefined();
  });
});
