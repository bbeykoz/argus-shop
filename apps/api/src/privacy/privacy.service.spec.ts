import { authFor, meta, rejection, USER_ID } from '../../test/kyc-helpers.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { testEnv } from '../test-env.js';
import { PrivacyService } from './privacy.service.js';

const grace = vi.hoisted(() => ({ days: undefined as number | undefined }));
vi.mock('@argus/config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@argus/config')>();
  return {
    ...actual,
    getMarketConfig: (market: 'TR' | 'BG') => {
      const config = actual.getMarketConfig(market);
      return grace.days === undefined
        ? config
        : { ...config, accountDeletionGraceDays: grace.days };
    },
  };
});

const env = testEnv();
const pii = new PiiCrypto(env);
const auth = authFor('TR');

function userRow(overrides: Record<string, unknown> = {}) {
  return {
    id: USER_ID,
    status: 'ACTIVE',
    locale: 'tr',
    passwordHash: 'hash',
    totpEnabledAt: null,
    totpSecretEnc: null,
    emailEnc: pii.encrypt('TR', 'a@example.com'),
    profile: { displayName: 'Ayşe' },
    ...overrides,
  };
}

function setup(
  options: { user?: unknown; recent?: unknown; password?: boolean; second?: false | 'totp' } = {},
) {
  const user = options.user === undefined ? userRow() : options.user;
  const db = {
    user: { findUnique: vi.fn(async () => user), update: vi.fn(async () => ({})) },
    consent: {
      findMany: vi.fn(async () => [
        {
          granted: false,
          createdAt: new Date('2026-12-02T00:00:00Z'),
          document: { type: 'MARKETING_CONSENT', version: 'v1' },
        },
        {
          granted: true,
          createdAt: new Date('2026-12-01T00:00:00Z'),
          document: { type: 'MARKETING_CONSENT', version: 'v1' },
        },
        {
          granted: true,
          createdAt: new Date('2026-12-01T00:00:00Z'),
          document: { type: 'TERMS', version: 'v1' },
        },
      ]),
      create: vi.fn(async () => ({})),
    },
    legalDocument: {
      upsert: vi.fn(async () => ({ id: 'doc' })),
      findFirst: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
    },
    dataRequest: {
      findFirst: vi.fn(async () => options.recent ?? null),
      findMany: vi.fn(async () => [
        {
          id: '0193a5b2-7c1e-7f00-8a00-00000000000d',
          type: 'EXPORT',
          status: 'COMPLETED',
          createdAt: new Date('2026-12-01T00:00:00Z'),
          completedAt: new Date('2026-12-01T00:01:00Z'),
          expiresAt: null,
        },
      ]),
      create: vi.fn(async () => ({
        id: '0193a5b2-7c1e-7f00-8a00-00000000000e',
        status: 'PENDING',
      })),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    session: {
      findMany: vi.fn(async () => [{ id: 's1' }, { id: 's2' }]),
      updateMany: vi.fn(async () => ({ count: 2 })),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };
  const passwords = { verify: vi.fn(async () => options.password ?? true) };
  const totp = { verifySecondFactor: vi.fn(async () => options.second ?? 'totp') };
  const revocations = { revoke: vi.fn(async () => undefined) };
  const mail = { sendInBackground: vi.fn() };
  const audit = { record: vi.fn(async () => undefined) };
  const queue = { enqueueExport: vi.fn(async () => undefined) };
  const jobs = { anonymize: vi.fn(async () => true) };
  const service = new PrivacyService(
    { db: () => db } as never,
    pii,
    passwords as never,
    totp as never,
    revocations as never,
    mail as never,
    audit as never,
    queue as never,
    jobs as never,
    { recompute: vi.fn(async () => null) } as never,
    env,
  );
  return { service, db, passwords, totp, revocations, mail, audit, queue, jobs };
}

describe('PrivacyService rızalar', () => {
  it('her metin için son karar ve güncel sürüm', async () => {
    const { service } = setup();
    await expect(service.consents(auth)).resolves.toEqual([
      {
        type: 'TERMS',
        granted: true,
        version: 'v1',
        currentVersion: '2026-12-07',
        decidedAt: '2026-12-01T00:00:00.000Z',
      },
      {
        type: 'PRIVACY_NOTICE',
        granted: false,
        version: null,
        currentVersion: '2026-12-07',
        decidedAt: null,
      },
      {
        type: 'MARKETING_CONSENT',
        granted: false,
        version: 'v1',
        currentVersion: '2026-12-07',
        decidedAt: '2026-12-02T00:00:00.000Z',
      },
    ]);
  });

  it('pazarlama izni yeni satır ve denetim kaydı yazar', async () => {
    const { service, db, audit } = setup();
    await service.setMarketingConsent(auth, true, { ip: '1.2.3.4', userAgent: undefined });
    expect(db.consent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: USER_ID, granted: true, userAgent: null }),
    });
    expect(audit.record).toHaveBeenCalled();
  });

  it('kullanıcı yoksa 401', async () => {
    expect(
      (await rejection(setup({ user: null }).service.setMarketingConsent(auth, true, meta))).key,
    ).toBe('common.errors.unauthorized');
    expect(
      (
        await rejection(
          setup({ user: userRow({ status: 'DELETED' }) }).service.requestExport(auth, meta),
        )
      ).key,
    ).toBe('common.errors.unauthorized');
  });
});

describe('PrivacyService veri indirme', () => {
  it('talep oluşturur ve kuyruğa ekler; listeler', async () => {
    const { service, queue } = setup();
    await expect(service.requestExport(auth, meta)).resolves.toEqual({
      id: 'tr_0193a5b2-7c1e-7f00-8a00-00000000000e',
      status: 'PENDING',
    });
    expect(queue.enqueueExport).toHaveBeenCalledWith('TR', '0193a5b2-7c1e-7f00-8a00-00000000000e');
    const list = await service.dataRequests(auth);
    expect(list[0]).toMatchObject({ type: 'EXPORT', status: 'COMPLETED', expiresAt: null });
  });

  it('son 24 saatte talep varsa 429', async () => {
    const { service, queue } = setup({ recent: { id: 'x' } });
    expect((await rejection(service.requestExport(auth, meta))).key).toBe(
      'profile.errors.exportTooSoon',
    );
    expect(queue.enqueueExport).not.toHaveBeenCalled();
  });
});

describe('PrivacyService hesap silme', () => {
  it('bekleme süresiyle planlar, oturumları kapatır, e-posta gönderir', async () => {
    const { service, db, revocations, mail, jobs } = setup();
    const result = await service.requestDeletion(auth, { password: 'p' }, meta);
    expect(result.status).toBe('scheduled');
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: USER_ID },
      data: expect.objectContaining({ status: 'PENDING_DELETION' }),
    });
    expect(db.session.updateMany).toHaveBeenCalledWith({
      where: { userId: USER_ID, revokedAt: null },
      data: { revokedAt: expect.any(Date), revokeReason: 'account_deletion' },
    });
    expect(revocations.revoke).toHaveBeenCalledWith(['s1', 's2']);
    expect(jobs.anonymize).not.toHaveBeenCalled();
    const sent = (
      mail.sendInBackground.mock.calls[0] as unknown as [{ subject: string; text: string }]
    )[0];
    expect(sent.subject).toBe('Hesap silme talebiniz alındı');
    expect(sent.text).toContain('http://tr.localhost:3000/tr/giris');
  });

  it('profilsiz hesapta da çalışır', async () => {
    const { service, mail } = setup({ user: userRow({ profile: null }) });
    await service.requestDeletion(auth, { password: 'p' }, meta);
    await service.cancelDeletion(authFor('TR'), meta).catch(() => undefined);
    expect(mail.sendInBackground).toHaveBeenCalled();
  });

  it('parola, ikinci adım ve zaten bekleyen talep denetimleri', async () => {
    expect(
      (
        await rejection(
          setup({ password: false }).service.requestDeletion(auth, { password: 'x' }, meta),
        )
      ).key,
    ).toBe('profile.errors.invalidPassword');
    const mfa = userRow({ totpEnabledAt: new Date() });
    expect(
      (await rejection(setup({ user: mfa }).service.requestDeletion(auth, { password: 'p' }, meta)))
        .key,
    ).toBe('profile.errors.secondFactorRequired');
    expect(
      (
        await rejection(
          setup({ user: mfa, second: false }).service.requestDeletion(
            auth,
            { password: 'p', code: '123456' },
            meta,
          ),
        )
      ).key,
    ).toBe('profile.errors.invalidSecondFactor');
    await expect(
      setup({ user: mfa }).service.requestDeletion(auth, { password: 'p', code: '123456' }, meta),
    ).resolves.toMatchObject({ status: 'scheduled' });
    const pending = userRow({ status: 'PENDING_DELETION' });
    expect(
      (
        await rejection(
          setup({ user: pending }).service.requestDeletion(auth, { password: 'p' }, meta),
        )
      ).key,
    ).toBe('profile.errors.deletionPending');
  });

  it('bekleme süresi 0 ise hemen anonimleştirir', async () => {
    grace.days = 0;
    try {
      const { service, jobs, mail } = setup();
      await expect(service.requestDeletion(auth, { password: 'p' }, meta)).resolves.toMatchObject({
        status: 'deleted',
      });
      expect(jobs.anonymize).toHaveBeenCalledWith('TR', USER_ID, expect.any(Date));
      expect(mail.sendInBackground).not.toHaveBeenCalled();
    } finally {
      grace.days = undefined;
    }
  });

  it('iptal: bekleyen talep yoksa 409, varsa etkinleştirir', async () => {
    expect((await rejection(setup().service.cancelDeletion(auth, meta))).key).toBe(
      'profile.errors.notPendingDeletion',
    );
    const { service, db, mail } = setup({ user: userRow({ status: 'PENDING_DELETION' }) });
    await service.cancelDeletion(auth, meta);
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: USER_ID },
      data: { status: 'ACTIVE', deletionRequestedAt: null, deletionScheduledFor: null },
    });
    expect(db.dataRequest.updateMany).toHaveBeenCalled();
    expect(mail.sendInBackground).toHaveBeenCalled();
  });
});
