import { maskEmail, maskPhone } from './masking.js';

describe('maskEmail', () => {
  it('yerel kısmın başı ve alan adı görünür', () => {
    expect(maskEmail('ali.veli@example.com')).toBe('al******@example.com');
    expect(maskEmail('ab@example.com')).toBe('a***@example.com');
  });

  it('geçersiz adres tamamen gizlenir', () => {
    expect(maskEmail('example.com')).toBe('***');
    expect(maskEmail('@example.com')).toBe('***');
  });
});

describe('maskPhone', () => {
  it('ülke kodu ve son iki hane görünür', () => {
    expect(maskPhone('+905551234567')).toBe('+90********67');
    expect(maskPhone('+359881234567')).toBe('+35********67');
  });

  it('kısa değer tamamen gizlenir', () => {
    expect(maskPhone('+9012')).toBe('***');
  });
});
