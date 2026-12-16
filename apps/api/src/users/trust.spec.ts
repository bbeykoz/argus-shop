import { getMarketConfig } from '@argus/config';
import { computeBadges, computeTrustScore, type TrustFacts, trustFacts } from './trust.js';

const now = new Date('2026-12-07T12:00:00Z');
const weights = getMarketConfig('TR').trustWeights;
const none: TrustFacts = {
  createdAt: now,
  emailVerified: false,
  phoneVerified: false,
  identityVerified: false,
  hasBankAccount: false,
  businessApproved: false,
  twoFactor: false,
  kycLevel: 0,
};
const all: TrustFacts = {
  createdAt: new Date('2024-01-01T00:00:00Z'),
  emailVerified: true,
  phoneVerified: true,
  identityVerified: true,
  hasBankAccount: true,
  businessApproved: true,
  twoFactor: true,
  kycLevel: 3,
};

describe('rozetler', () => {
  it('yeni ve doğrulanmamış üye yalnızca "yeni üye"', () => {
    expect(computeBadges(none, 30, now)).toEqual(['newMember']);
  });
  it('tam doğrulanmış eski kurumsal üye', () => {
    expect(computeBadges(all, 30, now)).toEqual([
      'phoneVerified',
      'identityVerified',
      'verifiedSeller',
      'businessStore',
      'twoFactor',
    ]);
  });
  it('doğrulanmış satıcı seviye 2 ister', () => {
    expect(computeBadges({ ...none, kycLevel: 2 }, 0, now)).toEqual(['verifiedSeller']);
  });
});

describe('güven puanı', () => {
  it('hiçbir doğrulama yoksa 0, hepsi ve 10 ay üyelikle 100', () => {
    expect(computeTrustScore(none, weights, now)).toBe(0);
    expect(computeTrustScore(all, weights, now)).toBe(100);
  });
  it('hesap yaşı tam ay sayısıyla ve üst sınırla', () => {
    const days = (d: number) => new Date(now.getTime() - d * 86_400_000);
    expect(computeTrustScore({ ...none, createdAt: days(29) }, weights, now)).toBe(0);
    expect(computeTrustScore({ ...none, createdAt: days(65) }, weights, now)).toBe(4);
    expect(computeTrustScore({ ...none, createdAt: days(3000) }, weights, now)).toBe(20);
    // Saat kayması: gelecekteki tarih negatif puan vermez.
    expect(computeTrustScore({ ...none, createdAt: days(-5) }, weights, now)).toBe(0);
  });
  it('düşük puan cezası: 4 altı ortalama düşürür, sıfırın altına inmez', () => {
    expect(computeTrustScore(all, weights, now, { average: 4.6 })).toBe(100);
    expect(computeTrustScore(all, weights, now, { average: 2.5 })).toBe(90);
    expect(computeTrustScore(all, weights, now, { average: 1 })).toBe(80);
    expect(computeTrustScore(none, weights, now, { average: 1 })).toBe(0);
    expect(computeTrustScore(all, weights, now, { average: null })).toBe(100);
  });
  it('e-posta + telefon + kimlik', () => {
    const facts = { ...none, emailVerified: true, phoneVerified: true, identityVerified: true };
    expect(computeTrustScore(facts, weights, now)).toBe(50);
  });
  it('100 ile sınırlı', () => {
    const heavy = { ...weights, identityVerified: 100 };
    expect(computeTrustScore(all, heavy, now)).toBe(100);
  });
});

describe('trustFacts', () => {
  it('veritabanı satırını gerçeklere çevirir', () => {
    expect(
      trustFacts({
        createdAt: now,
        emailVerifiedAt: now,
        phoneVerifiedAt: null,
        identityVerifiedAt: now,
        totpEnabledAt: null,
        kycLevel: 1,
        business: { status: 'PENDING' },
        _count: { bankAccounts: 2 },
      }),
    ).toEqual({
      createdAt: now,
      emailVerified: true,
      phoneVerified: false,
      identityVerified: true,
      hasBankAccount: true,
      businessApproved: false,
      twoFactor: false,
      kycLevel: 1,
    });
  });
});
