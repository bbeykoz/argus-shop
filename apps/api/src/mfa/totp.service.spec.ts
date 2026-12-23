import { generate } from 'otplib';
import { fakeRedisService } from '../../test/fake-redis.js';
import { AppException } from '../common/app.exception.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { testEnv } from '../test-env.js';
import { TotpService } from './totp.service.js';

const env = testEnv();
const pii = new PiiCrypto(env);
const USER_ID = '0193a5b2-7c1e-7f00-8a00-0123456789ab';
const auth = {
  userId: USER_ID,
  publicId: `tr_${USER_ID}`,
  market: 'TR',
  sessionId: USER_ID,
} as const;
const meta = { ip: '1.2.3.4', userAgent: 'ua' };
const now = () => Math.floor(Date.now() / 1000);

function setup(userOverrides: Record<string, unknown> = {}) {
  const user = {
    id: USER_ID,
    status: 'ACTIVE',
    emailEnc: pii.encrypt('TR', 'ali@example.com'),
    passwordHash: 'hash:parola',
    totpEnabledAt: null as Date | null,
    totpSecretEnc: null as string | null,
    ...userOverrides,
  };
  const db = {
    user: {
      findUnique: vi.fn(async (): Promise<unknown> => user),
      update: vi.fn(async () => ({})),
    },
    recoveryCode: {
      deleteMany: vi.fn(async () => ({})),
      createMany: vi.fn(async () => ({})),
      updateMany: vi.fn(async () => ({ count: 1 })),
      count: vi.fn(async () => 7),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };
  const redis = fakeRedisService();
  const passwords = { verify: vi.fn(async (h: string, p: string) => h === `hash:${p}`) };
  const audit = { record: vi.fn(async () => undefined) };
  const service = new TotpService(
    { db: () => db } as never,
    redis.service as never,
    pii,
    passwords as never,
    audit as never,
    env,
  );
  return { service, db, redis, user, audit };
}

async function rejection(promise: Promise<unknown>) {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(AppException);
  return error as AppException;
}

describe('TotpService kurulum', () => {
  it('kurulum → ilk kodla açma → 10 yedek kod (özetlenmiş)', async () => {
    const { service, db, redis, audit } = setup();
    const { secret, otpauthUri, expiresIn } = await service.setup(auth);
    expect(otpauthUri).toBe(`otpauth://totp/Argus:ali%40example.com?secret=${secret}&issuer=Argus`);
    expect(expiresIn).toBe(600);

    expect((await rejection(service.enable(auth, '000000', meta))).key).toBe(
      'auth.errors.mfaInvalid',
    );
    const { recoveryCodes } = await service.enable(auth, await generate({ secret }), meta);
    expect(recoveryCodes).toHaveLength(10);

    const update = (
      db.user.update.mock.calls[0] as unknown as [{ data: { totpSecretEnc: string } }]
    )[0];
    expect(pii.decrypt('TR', update.data.totpSecretEnc)).toBe(secret);
    const created = (
      db.recoveryCode.createMany.mock.calls[0] as unknown as [{ data: { codeHash: string }[] }]
    )[0];
    expect(created.data.map((c) => c.codeHash)).not.toContain(recoveryCodes[0]);
    expect(redis.client.strings.has(`totp:setup:${USER_ID}`)).toBe(false);
    expect(audit.record).toHaveBeenCalledWith(
      db,
      'TR',
      expect.objectContaining({ action: 'auth.totp_enabled' }),
    );
  });

  it('açıkken yeniden kurulamaz; kurulum süresi dolduysa açılamaz', async () => {
    expect(
      (await rejection(setup({ totpEnabledAt: new Date() }).service.setup(auth))).getStatus(),
    ).toBe(409);
    expect(
      (
        await rejection(setup({ totpEnabledAt: new Date() }).service.enable(auth, '1', meta))
      ).getStatus(),
    ).toBe(409);
    expect((await rejection(setup().service.enable(auth, '123456', meta))).key).toBe(
      'auth.errors.totpSetupMissing',
    );
  });

  it('silinmiş kullanıcı 401; Redis yoksa 503', async () => {
    const deleted = setup({ status: 'DELETED' });
    expect((await rejection(deleted.service.setup(auth))).getStatus()).toBe(401);
    const { db } = setup();
    db.user.findUnique.mockResolvedValueOnce(null);
    const noRedis = new TotpService(
      { db: () => db } as never,
      { ready: () => Promise.reject(new Error('down')) } as never,
      pii,
      {} as never,
      {} as never,
      env,
    );
    expect((await rejection(noRedis.setup(auth))).getStatus()).toBe(401);
    expect((await rejection(noRedis.setup(auth))).getStatus()).toBe(503);
  });
});

describe('TotpService ikinci faktör ve kapatma', () => {
  const secret = 'JA77WRBZK4H7X45VHM43TKDKF32QJRZF';
  const enabled = () =>
    setup({ totpEnabledAt: new Date(), totpSecretEnc: pii.encrypt('TR', secret) });

  it('TOTP kodunu kabul eder, aynı adımı ikinci kez kabul etmez', async () => {
    const { service, user } = enabled();
    const code = await generate({ secret });
    await expect(service.verifySecondFactor('TR', user, code)).resolves.toBe('totp');
    await expect(service.verifySecondFactor('TR', user, code)).resolves.toBe(false);
    await expect(
      service.verifySecondFactor('TR', user, await generate({ secret, epoch: now() - 300 })),
    ).resolves.toBe(false);
  });

  it('yedek kodu tek kullanımlık olarak tüketir; biçimsiz girdi ve TOTP kapalıysa false', async () => {
    const { service, user, db } = enabled();
    await expect(service.verifySecondFactor('TR', user, 'ABCDE-23456')).resolves.toBe('recovery');
    expect(db.recoveryCode.updateMany).toHaveBeenCalledWith({
      where: {
        userId: USER_ID,
        codeHash: pii.hash('TR', 'recovery', `${USER_ID}:abcde23456`),
        usedAt: null,
      },
      data: { usedAt: expect.any(Date) },
    });
    db.recoveryCode.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(service.verifySecondFactor('TR', user, 'abcde23456')).resolves.toBe(false);
    await expect(service.verifySecondFactor('TR', user, 'x!')).resolves.toBe(false);
    await expect(
      service.verifySecondFactor('TR', { id: USER_ID, totpSecretEnc: null }, '123456'),
    ).resolves.toBe(false);
  });

  it('kapatma: parola ve kod gerekli', async () => {
    const { service, db } = enabled();
    expect((await rejection(service.disable(auth, 'yanlis', '123456', meta))).key).toBe(
      'auth.errors.invalidPassword',
    );
    expect((await rejection(service.disable(auth, 'parola', '000000', meta))).key).toBe(
      'auth.errors.mfaInvalid',
    );
    await service.disable(auth, 'parola', await generate({ secret }), meta);
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: USER_ID },
      data: { totpSecretEnc: null, totpEnabledAt: null },
    });
    expect(db.recoveryCode.deleteMany).toHaveBeenCalled();
    expect((await rejection(setup().service.disable(auth, 'parola', '1', meta))).getStatus()).toBe(
      409,
    );
  });
});

describe('TotpService yedek kodlar', () => {
  const secret = 'JA77WRBZK4H7X45VHM43TKDKF32QJRZF';
  const enabled = () =>
    setup({ totpEnabledAt: new Date(), totpSecretEnc: pii.encrypt('TR', secret) });

  it('kalan kod sayısı; 2FA kapalıysa 409', async () => {
    const { service, db } = enabled();
    await expect(service.remainingRecoveryCodes(auth)).resolves.toEqual({ remaining: 7 });
    expect(db.recoveryCode.count).toHaveBeenCalledWith({
      where: { userId: USER_ID, usedAt: null },
    });
    expect((await rejection(setup().service.remainingRecoveryCodes(auth))).key).toBe(
      'auth.errors.totpNotEnabled',
    );
  });

  it('yenileme: parola ve ikinci faktör gerekir; eski kodlar silinir, yeni 10 kod döner', async () => {
    const { service, db, audit } = enabled();
    expect(
      (await rejection(service.regenerateRecoveryCodes(auth, 'yanlis', '000000', meta))).key,
    ).toBe('auth.errors.invalidPassword');
    expect(
      (await rejection(service.regenerateRecoveryCodes(auth, 'parola', '000000', meta))).key,
    ).toBe('auth.errors.mfaInvalid');
    expect(db.recoveryCode.deleteMany).not.toHaveBeenCalled();

    const { recoveryCodes } = await service.regenerateRecoveryCodes(
      auth,
      'parola',
      await generate({ secret }),
      meta,
    );
    expect(recoveryCodes).toHaveLength(10);
    expect(db.recoveryCode.deleteMany).toHaveBeenCalledWith({ where: { userId: USER_ID } });
    const created = (
      db.recoveryCode.createMany.mock.calls[0] as unknown as [{ data: { codeHash: string }[] }]
    )[0].data;
    expect(created).toHaveLength(10);
    expect(JSON.stringify(created)).not.toContain(recoveryCodes[0]!.replace('-', ''));
    expect(audit.record).toHaveBeenCalledWith(
      expect.anything(),
      'TR',
      expect.objectContaining({ action: 'auth.recovery_codes_regenerated' }),
    );
    expect(
      (await rejection(setup().service.regenerateRecoveryCodes(auth, 'parola', '123456', meta)))
        .key,
    ).toBe('auth.errors.totpNotEnabled');
  });
});
