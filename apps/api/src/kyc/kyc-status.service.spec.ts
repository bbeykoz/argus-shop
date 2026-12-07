import { KycStatusService } from './kyc-status.service.js';
import { authFor, rejection } from '../../test/kyc-helpers.js';

function setup(user: unknown) {
  const db = { user: { findUnique: vi.fn(async () => user) } };
  return new KycStatusService({ db: () => db } as never);
}

const base = {
  status: 'ACTIVE',
  kycLevel: 1,
  phoneVerifiedAt: new Date(),
  identityVerifiedAt: null,
  business: null,
  identityVerifications: [] as { status: string }[],
  _count: { bankAccounts: 0 },
};

describe('KycStatusService', () => {
  it('eksik adımları ve kimlik durumunu döner', async () => {
    await expect(setup(base).status(authFor('TR'))).resolves.toEqual({
      level: 1,
      identity: 'none',
      bankAccounts: 0,
      business: null,
      missing: ['identity', 'bankAccount', 'business'],
    });
    const pending = { ...base, identityVerifications: [{ status: 'PENDING' }] };
    expect((await setup(pending).status(authFor('TR'))).identity).toBe('pending');
    const rejected = {
      ...base,
      phoneVerifiedAt: null,
      identityVerifications: [{ status: 'REJECTED' }],
    };
    const result = await setup(rejected).status(authFor('TR'));
    expect(result.identity).toBe('rejected');
    expect(result.missing[0]).toBe('phone');
  });

  it('tam doğrulanmış kurumsal hesap: eksik yok', async () => {
    const full = {
      ...base,
      kycLevel: 3,
      identityVerifiedAt: new Date(),
      business: { status: 'APPROVED' },
      _count: { bankAccounts: 2 },
    };
    await expect(setup(full).status(authFor('BG'))).resolves.toMatchObject({
      level: 3,
      identity: 'verified',
      business: 'APPROVED',
      missing: [],
    });
  });

  it('silinmiş veya olmayan kullanıcı 401', async () => {
    expect((await rejection(setup(null).status(authFor('TR')))).key).toBe(
      'common.errors.unauthorized',
    );
    expect((await rejection(setup({ ...base, status: 'DELETED' }).status(authFor('TR')))).key).toBe(
      'common.errors.unauthorized',
    );
  });
});
