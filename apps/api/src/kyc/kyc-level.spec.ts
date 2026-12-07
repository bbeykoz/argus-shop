import { computeKycLevel, recalculateKycLevel } from './kyc-level.js';

const none = {
  phoneVerified: false,
  identityVerified: false,
  hasBankAccount: false,
  businessApproved: false,
};

describe('computeKycLevel', () => {
  it('her seviye öncekini gerektirir', () => {
    expect(computeKycLevel(none)).toBe(0);
    expect(computeKycLevel({ ...none, identityVerified: true, hasBankAccount: true })).toBe(0);
    expect(computeKycLevel({ ...none, phoneVerified: true })).toBe(1);
    expect(computeKycLevel({ ...none, phoneVerified: true, identityVerified: true })).toBe(1);
    expect(
      computeKycLevel({
        ...none,
        phoneVerified: true,
        identityVerified: true,
        hasBankAccount: true,
      }),
    ).toBe(2);
    expect(
      computeKycLevel({
        phoneVerified: true,
        identityVerified: true,
        hasBankAccount: true,
        businessApproved: true,
      }),
    ).toBe(3);
    expect(computeKycLevel({ ...none, phoneVerified: true, businessApproved: true })).toBe(1);
  });
});

describe('recalculateKycLevel', () => {
  it('kayıtlardan hesaplar; seviye 3 kullanıcıyı kurumsal yapar', async () => {
    const update = vi.fn(async () => ({}));
    const db = {
      user: {
        findUniqueOrThrow: vi.fn(async () => ({
          phoneVerifiedAt: new Date(),
          identityVerifiedAt: new Date(),
          business: { status: 'APPROVED' },
          _count: { bankAccounts: 1 },
        })),
        update,
      },
    };
    await expect(recalculateKycLevel(db as never, 'u1')).resolves.toBe(3);
    expect(update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { kycLevel: 3, type: 'BUSINESS' },
    });

    db.user.findUniqueOrThrow.mockResolvedValueOnce({
      phoneVerifiedAt: new Date(),
      identityVerifiedAt: null,
      business: null,
      _count: { bankAccounts: 0 },
    } as never);
    await expect(recalculateKycLevel(db as never, 'u1')).resolves.toBe(1);
    expect(update).toHaveBeenLastCalledWith({ where: { id: 'u1' }, data: { kycLevel: 1 } });
  });
});
