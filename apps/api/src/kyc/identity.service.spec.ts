import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { testEnv } from '../test-env.js';
import { IdentityService } from './identity.service.js';
import { authFor, meta, OTHER_ID, rejection, USER_ID } from '../../test/kyc-helpers.js';
import { DevIdentityProvider, IdentityProviders } from './providers.js';

const env = testEnv({ KYC_MAX_IDENTITY_ATTEMPTS_PER_DAY: '2' });
const pii = new PiiCrypto(env);
const tr = {
  nationalId: '10000000146',
  firstName: 'Ayşe',
  lastName: 'Yılmaz',
  birthDate: '1990-01-15',
};
const bg = {
  nationalId: '9001151230',
  firstName: 'Иван',
  lastName: 'Петров',
  birthDate: '1990-01-15',
};

function fakeDb(user: unknown, owner: unknown = null) {
  const db = {
    user: {
      findUnique: vi.fn(async () => user),
      findFirst: vi.fn(async () => owner),
      findUniqueOrThrow: vi.fn(async () => ({
        phoneVerifiedAt: new Date(),
        identityVerifiedAt: new Date(),
        business: null,
        _count: { bankAccounts: 0 },
      })),
      update: vi.fn(async () => ({})),
    },
    identityVerification: { create: vi.fn(async () => ({})) },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };
  return db;
}

function setup(
  options: {
    user?: Record<string, unknown> | null;
    owner?: unknown;
    result?: 'verified' | 'rejected' | 'pending';
    redisDown?: boolean;
  } = {},
) {
  const user =
    options.user === null
      ? null
      : { id: USER_ID, status: 'ACTIVE', identityVerifiedAt: null, ...options.user };
  const dbs = { TR: fakeDb(user, options.owner), BG: fakeDb(user, options.owner) };
  const databases = { db: (m: 'TR' | 'BG') => dbs[m], marketsStartingWith: () => ['TR', 'BG'] };
  let count = 0;
  const client = {
    incr: vi.fn(async () => ++count),
    expire: vi.fn(async () => 1),
  };
  const redis = {
    ready: vi.fn(async () => {
      if (options.redisDown) throw new Error('down');
      return client;
    }),
  };
  const dev = new DevIdentityProvider();
  if (options.result === 'pending') {
    vi.spyOn(dev, 'verify').mockResolvedValue({ status: 'pending' });
  }
  const providers = new IdentityProviders({ TR: dev, BG: dev });
  const audit = { record: vi.fn(async () => undefined) };
  const service = new IdentityService(
    databases as never,
    pii,
    redis as never,
    providers,
    audit as never,
    env,
  );
  return { service, dbs, client, audit };
}

describe('IdentityService', () => {
  it('TR: doğrulanan kimliği şifreli yazar ve seviyeyi yeniden hesaplar', async () => {
    const { service, dbs, client, audit } = setup();
    await expect(service.verify(authFor('TR'), tr, meta)).resolves.toEqual({ status: 'verified' });
    const update = dbs.TR.user.update.mock.calls[0] as unknown as [
      { data: Record<string, string> },
    ];
    expect(update[0].data.nationalIdHash).toBe(pii.hash('TR', 'nationalId', tr.nationalId));
    expect(pii.decrypt('TR', update[0].data.legalNameEnc!)).toBe('Ayşe Yılmaz');
    expect(dbs.TR.identityVerification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ provider: 'dev', status: 'VERIFIED', providerRef: 'dev-tr' }),
    });
    expect(client.expire).toHaveBeenCalledWith(`kyc:id:${USER_ID}`, 86_400);
    expect(audit.record).toHaveBeenCalled();
  });

  it('BG: ЕГН ile doğum tarihi uyuşmazsa 400', async () => {
    const { service } = setup();
    await expect(service.verify(authFor('BG'), bg, meta)).resolves.toEqual({ status: 'verified' });
    expect(
      (await rejection(service.verify(authFor('BG'), { ...bg, birthDate: '1990-01-16' }, meta)))
        .key,
    ).toBe('kyc.errors.invalidNationalId');
  });

  it('geçersiz numara, geçersiz tarih ve yaş sınırı', async () => {
    const { service } = setup();
    const auth = authFor('TR');
    expect(
      (await rejection(service.verify(auth, { ...tr, nationalId: '10000000147' }, meta))).key,
    ).toBe('kyc.errors.invalidNationalId');
    expect(
      (await rejection(service.verify(auth, { ...tr, birthDate: '1990-02-31x' }, meta))).key,
    ).toBe('kyc.errors.invalidNationalId');
    const underage = await rejection(
      service.verify(auth, { ...tr, birthDate: '2020-01-01' }, meta),
    );
    expect(underage.key).toBe('kyc.errors.underage');
    expect(underage.details.values).toEqual({ age: 18 });
  });

  it('kullanıcı yok 401, zaten doğrulanmış 409', async () => {
    expect(
      (await rejection(setup({ user: null }).service.verify(authFor('TR'), tr, meta))).key,
    ).toBe('common.errors.unauthorized');
    const verified = setup({ user: { identityVerifiedAt: new Date() } });
    expect((await rejection(verified.service.verify(authFor('TR'), tr, meta))).key).toBe(
      'kyc.errors.identityAlreadyVerified',
    );
  });

  it('kimlik başka hesaptaysa 409; kendi hesabıysa devam eder', async () => {
    const taken = setup({ owner: { id: OTHER_ID } });
    expect((await rejection(taken.service.verify(authFor('TR'), tr, meta))).key).toBe(
      'kyc.errors.identityInUse',
    );
    const own = setup({ owner: { id: USER_ID } });
    await expect(own.service.verify(authFor('TR'), tr, meta)).resolves.toEqual({
      status: 'verified',
    });
  });

  it('reddedilen 422 (deneme kaydı yazılır), bekleyen 202 yanıtı', async () => {
    const rejected = setup();
    expect(
      (await rejection(rejected.service.verify(authFor('TR'), { ...tr, lastName: 'Reddet' }, meta)))
        .key,
    ).toBe('kyc.errors.identityRejected');
    expect(rejected.dbs.TR.identityVerification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ status: 'REJECTED', failureCode: 'dev_rejected' }),
    });
    expect(rejected.dbs.TR.user.update).not.toHaveBeenCalled();

    const pending = setup({ result: 'pending' });
    await expect(pending.service.verify(authFor('TR'), tr, meta)).resolves.toEqual({
      status: 'pending',
    });
    expect(pending.dbs.TR.identityVerification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ status: 'PENDING', decidedAt: null, providerRef: null }),
    });
  });

  it('günlük deneme sınırı 429; Redis yoksa 503', async () => {
    const { service } = setup();
    await service.verify(authFor('TR'), tr, meta);
    await service.verify(authFor('TR'), tr, meta);
    expect((await rejection(service.verify(authFor('TR'), tr, meta))).key).toBe(
      'kyc.errors.tooManyAttempts',
    );
    expect(
      (await rejection(setup({ redisDown: true }).service.verify(authFor('TR'), tr, meta))).key,
    ).toBe('common.errors.unavailable');
  });
});
