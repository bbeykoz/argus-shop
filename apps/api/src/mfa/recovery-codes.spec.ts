import { generateRecoveryCodes, normalizeRecoveryCode } from './recovery-codes.js';

describe('yedek kodlar', () => {
  it('10 benzersiz, karıştırılmayan karakterli kod üretir', () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) expect(code).toMatch(/^[a-hj-km-np-z2-9]{5}-[a-hj-km-np-z2-9]{5}$/);
  });

  it('girdiyi normalize eder', () => {
    expect(normalizeRecoveryCode(' ABCDE - 23456 ')).toBe('abcde23456');
  });
});
