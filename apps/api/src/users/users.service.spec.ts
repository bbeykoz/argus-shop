import { AppException } from '../common/app.exception.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { testEnv } from '../test-env.js';
import { UsersService } from './users.service.js';

const pii = new PiiCrypto(testEnv());
const USER_ID = '0193a5b2-7c1e-7f00-8a00-0123456789ab';
const auth = {
  userId: USER_ID,
  publicId: `bg_${USER_ID}`,
  market: 'BG',
  sessionId: USER_ID,
} as const;

function setup(record: unknown) {
  const findUnique = vi.fn(async () => record);
  const databases = { db: vi.fn(() => ({ user: { findUnique } })) };
  return { service: new UsersService(databases as never, pii), databases };
}

describe('UsersService.me', () => {
  it('kendi hesabını çözülmüş e-postayla döner', async () => {
    const createdAt = new Date();
    const { service, databases } = setup({
      id: USER_ID,
      market: 'BG',
      locale: 'tr',
      emailEnc: pii.encrypt('BG', 'ayse@example.bg'),
      emailVerifiedAt: createdAt,
      phoneEnc: pii.encrypt('BG', '+359888123456'),
      phoneVerifiedAt: createdAt,
      totpEnabledAt: null,
      type: 'INDIVIDUAL',
      kycLevel: 0,
      status: 'ACTIVE',
      profile: { displayName: 'Ayşe' },
      createdAt,
    });
    await expect(service.me(auth)).resolves.toEqual({
      id: `bg_${USER_ID}`,
      market: 'BG',
      locale: 'tr',
      email: 'ayse@example.bg',
      emailVerified: true,
      phone: '+359888123456',
      phoneVerified: true,
      twoFactorEnabled: false,
      type: 'INDIVIDUAL',
      kycLevel: 0,
      status: 'ACTIVE',
      displayName: 'Ayşe',
      createdAt,
    });
    expect(databases.db).toHaveBeenCalledWith('BG');
  });

  it('bulunamayan veya silinmiş hesapta 401', async () => {
    await expect(setup(null).service.me(auth)).rejects.toBeInstanceOf(AppException);
    await expect(setup({ status: 'DELETED' }).service.me(auth)).rejects.toBeInstanceOf(
      AppException,
    );
  });
});
