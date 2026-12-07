import { AppException } from '../common/app.exception.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { testEnv } from '../test-env.js';
import { PhoneService } from './phone.service.js';

const env = testEnv();
const pii = new PiiCrypto(env);
const USER_ID = '0193a5b2-7c1e-7f00-8a00-0123456789ab';
const auth = {
  userId: USER_ID,
  publicId: `bg_${USER_ID}`,
  market: 'BG',
  sessionId: USER_ID,
} as const;
const meta = { ip: '1.2.3.4', userAgent: 'ua' };

function fakeDb(user: unknown) {
  const db = {
    user: {
      findUnique: vi.fn(async () => user),
      findFirst: vi.fn(async (): Promise<unknown> => null),
      update: vi.fn(async () => ({})),
    },
    auditLog: { create: vi.fn() },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };
  return db;
}

function setup(userOverrides: Record<string, unknown> = {}) {
  const user = { id: USER_ID, status: 'ACTIVE', locale: 'tr', kycLevel: 0, ...userOverrides };
  const dbs = { BG: fakeDb(user), TR: fakeDb(null) };
  const databases = {
    db: (m: 'TR' | 'BG') => dbs[m],
    marketsStartingWith: () => ['BG', 'TR'],
  };
  const otp = {
    issue: vi.fn(async () => '123456'),
    verify: vi.fn(async () => '+359888123456'),
  };
  const sms = { send: vi.fn(async () => undefined) };
  const audit = { record: vi.fn(async () => undefined) };
  const service = new PhoneService(
    databases as never,
    pii,
    otp as never,
    sms as never,
    audit as never,
    env,
  );
  return { service, dbs, otp, sms, audit };
}

async function rejection(promise: Promise<unknown>) {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(AppException);
  return error as AppException;
}

describe('PhoneService.sendCode', () => {
  it('numarayı market bölgesiyle çözer ve kullanıcının dilinde SMS gönderir', async () => {
    const { service, otp, sms, audit } = setup();
    await expect(service.sendCode(auth, '0888 123 456', meta)).resolves.toEqual({
      status: 'accepted',
      expiresIn: 300,
      resendIn: 60,
    });
    expect(otp.issue).toHaveBeenCalledWith('BG', USER_ID, '+359888123456');
    expect(sms.send).toHaveBeenCalledWith(
      '+359888123456',
      expect.stringMatching(/^Argus doğrulama kodunuz: 123456\. Kod 5 dakika/),
    );
    expect(audit.record).toHaveBeenCalled();
  });

  it('geçersiz numara 400, silinmiş kullanıcı 401', async () => {
    const { service, otp } = setup();
    expect((await rejection(service.sendCode(auth, '0212 123 45 67', meta))).key).toBe(
      'auth.errors.invalidPhone',
    );
    expect(otp.issue).not.toHaveBeenCalled();
    expect(
      (await rejection(setup({ status: 'DELETED' }).service.sendCode(auth, 'x', meta))).getStatus(),
    ).toBe(401);
  });
});

describe('PhoneService.confirm', () => {
  it('numarayı şifreli yazar, KYC seviyesini en az 1 yapar', async () => {
    const { service, dbs } = setup({ kycLevel: 2 });
    await service.confirm(auth, '123456', meta);
    const data = (
      dbs.BG.user.update.mock.calls[0] as unknown as [{ data: Record<string, unknown> }]
    )[0].data;
    expect(data).toMatchObject({
      phoneHash: pii.hash('BG', 'phone', '+359888123456'),
      phoneVerifiedAt: expect.any(Date),
      kycLevel: 2,
    });
    expect(pii.decrypt('BG', data.phoneEnc as string)).toBe('+359888123456');
  });

  it('aynı kullanıcının kendi numarasını yeniden doğrulamasına izin verir', async () => {
    const { service, dbs } = setup();
    dbs.BG.user.findFirst.mockResolvedValueOnce({ id: USER_ID });
    await service.confirm(auth, '123456', meta);
    expect(
      (dbs.BG.user.update.mock.calls[0] as unknown as [{ data: { kycLevel: number } }])[0].data
        .kycLevel,
    ).toBe(1);
  });

  it('başka markette veya başka hesapta kayıtlı numara 409', async () => {
    const other = setup();
    other.dbs.TR.user.findFirst.mockResolvedValueOnce({ id: USER_ID });
    expect((await rejection(other.service.confirm(auth, '123456', meta))).key).toBe(
      'auth.errors.phoneInUse',
    );
    expect(other.dbs.BG.user.update).not.toHaveBeenCalled();

    const race = setup();
    race.dbs.BG.$transaction.mockRejectedValueOnce(
      Object.assign(new Error('u'), { code: 'P2002' }),
    );
    expect((await rejection(race.service.confirm(auth, '123456', meta))).key).toBe(
      'auth.errors.phoneInUse',
    );

    const broken = setup();
    broken.dbs.BG.$transaction.mockRejectedValueOnce(new Error('db'));
    await expect(broken.service.confirm(auth, '123456', meta)).rejects.toThrow('db');
  });
});
