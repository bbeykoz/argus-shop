import { describe, expect, it } from 'vitest';
import { loginEmail, parseTrialDomain } from './trial-login.js';

describe('loginEmail', () => {
  it('deneme alan adı varken @ içermeyen ad e-postaya tamamlanır', () => {
    expect(loginEmail('deneme', 'argus.test')).toBe('deneme@argus.test');
    expect(loginEmail('kisi@example.com', 'argus.test')).toBe('kisi@example.com');
    expect(loginEmail('', 'argus.test')).toBe('');
  });

  it('deneme kapalıyken girilen değer değişmez', () => {
    expect(loginEmail('deneme', null)).toBe('deneme');
  });
});

describe('parseTrialDomain', () => {
  it('boş değer kapalı demektir; alan adı olmayan değer reddedilir', () => {
    expect(parseTrialDomain(undefined)).toBeNull();
    expect(parseTrialDomain('')).toBeNull();
    expect(parseTrialDomain(' Argus.Test ')).toBe('argus.test');
    expect(() => parseTrialDomain('argus')).toThrow();
    expect(() => parseTrialDomain('a@b.test')).toThrow();
  });
});
