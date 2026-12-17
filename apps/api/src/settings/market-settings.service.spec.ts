import { applyMarketOverrides, getMarketConfig, marketDefaults } from '@argus/config';
import { encodeId } from '@argus/types';
import { fakeRedisService } from '../../test/fake-redis.js';
import { memoryRouter } from '../../test/memory-db.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import type { RedisService } from '../infra/redis.service.js';
import { testEnv } from '../test-env.js';
import {
  applyStoredOverrides,
  MarketSettingsService,
  SETTINGS_CHANNEL,
  SETTINGS_POLL_MS,
} from './market-settings.service.js';

const ADMIN = '0193a5b2-7c1e-7f00-8a00-000000000001';
const META = { ip: '127.0.0.1', userAgent: 'vitest' };
const admin = (market: 'TR' | 'BG' = 'TR'): AuthUser => ({
  userId: ADMIN,
  publicId: encodeId(market, ADMIN),
  market,
  sessionId: ADMIN,
});
const LISTING = marketDefaults('TR').listing;
const listing = (patch: Partial<typeof LISTING>) => ({ ...LISTING, ...patch });

function setup() {
  const { dbs, router } = memoryRouter();
  const redis = fakeRedisService();
  const env = testEnv();
  const settings = new MarketSettingsService(
    router as unknown as DatabaseRouter,
    redis.service as unknown as RedisService,
    new AuditService(new PiiCrypto(env)),
    env,
  );
  return { db: dbs.TR, bg: dbs.BG, redis: redis.client, settings };
}

const errorOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppException)
      return { key: error.key, status: error.getStatus(), ...error.details };
    throw error;
  }
  throw new Error('hata bekleniyordu');
};

afterEach(() => {
  applyMarketOverrides('TR', {});
  applyMarketOverrides('BG', {});
});

describe('MarketSettingsService (Faz 8l)', () => {
  it('kaydeder, farkı saklar, anında uygular ve yayınlar', async () => {
    const t = setup();
    await t.settings.reloadAll();
    const view = await t.settings.save(
      'TR',
      admin(),
      'listing',
      { value: listing({ durationDays: 45 }), version: 0, reason: 'Kampanya dönemi' },
      META,
    );
    expect(getMarketConfig('TR').listing.durationDays).toBe(45);
    expect(getMarketConfig('BG').listing.durationDays).toBe(
      marketDefaults('BG').listing.durationDays,
    );
    const section = view.sections.find((s) => s.section === 'listing')!;
    expect(section).toMatchObject({
      override: { durationDays: 45 },
      version: 1,
      invalid: false,
      public: true,
      updatedBy: encodeId('TR', ADMIN),
    });
    expect((section.effective as typeof LISTING).durationDays).toBe(45);
    expect((section.defaults as typeof LISTING).durationDays).toBe(LISTING.durationDays);
    expect(section.schema).toMatchObject({ type: 'object' });
    expect(view.locked).toContain('payments.provider');
    expect(t.redis.published).toEqual([[SETTINGS_CHANNEL, 'TR']]);
    expect(t.db.auditLog.rows).toMatchObject([{ action: 'settings.saved', actorId: ADMIN }]);
    expect(t.db.marketSettingChange.rows).toMatchObject([
      { section: 'listing', before: null, after: { durationDays: 45 }, version: 1 },
    ]);
  });

  it('sürüm çakışmasında 409, değişiklik yoksa 422', async () => {
    const t = setup();
    const body = { value: listing({ durationDays: 45 }), version: 0, reason: 'İlk değişiklik' };
    await t.settings.save('TR', admin(), 'listing', body, META);
    expect(await errorOf(t.settings.save('TR', admin(), 'listing', body, META))).toMatchObject({
      key: 'settings.errors.versionConflict',
      status: 409,
    });
    expect(
      await errorOf(t.settings.save('TR', admin(), 'listing', { ...body, version: 1 }, META)),
    ).toMatchObject({ key: 'settings.errors.unchanged', status: 422 });
  });

  it('geçersiz değer ve kilitli alan alan yoluyla reddedilir; kayıt değişmez', async () => {
    const t = setup();
    expect(
      await errorOf(
        t.settings.save(
          'TR',
          admin(),
          'listing',
          { value: listing({ durationDays: -5 }), version: 0, reason: 'Hatalı değer' },
          META,
        ),
      ),
    ).toMatchObject({
      key: 'settings.errors.invalid',
      status: 422,
      fields: [{ field: 'listing.durationDays', code: 'too_small' }],
    });
    const payments = marketDefaults('TR').payments;
    expect(
      await errorOf(
        t.settings.save(
          'TR',
          admin(),
          'payments',
          { value: { ...payments, provider: 'mangopay' }, version: 0, reason: 'Sağlayıcı' },
          META,
        ),
      ),
    ).toMatchObject({
      key: 'settings.errors.locked',
      fields: [{ field: 'payments.provider', code: 'locked' }],
    });
    expect(t.db.marketSetting.rows).toEqual([]);
    expect(
      await errorOf(
        t.settings.save(
          'TR',
          admin(),
          'currency',
          {
            value: 'EUR',
            version: 0,
            reason: 'Kimlik alanı',
          },
          META,
        ),
      ),
    ).toMatchObject({ key: 'settings.errors.sectionUnknown', status: 404 });
  });

  it('sıfırlar ve geri alır; geçmiş yeniden eskiye sıralı', async () => {
    const t = setup();
    await t.settings.save(
      'TR',
      admin(),
      'newMemberDays',
      { value: 10, version: 0, reason: 'Bir' },
      META,
    );
    await t.settings.save(
      'TR',
      admin(),
      'newMemberDays',
      { value: 20, version: 1, reason: 'İki' },
      META,
    );
    expect(getMarketConfig('TR').newMemberDays).toBe(20);

    const { changes } = await t.settings.history('TR', 'newMemberDays');
    expect(changes.map((c) => c.after)).toEqual([20, 10]);
    await t.settings.revert('TR', admin(), changes[0]!.id, { version: 2, reason: 'Geri al' }, META);
    expect(getMarketConfig('TR').newMemberDays).toBe(10);

    const view = await t.settings.reset(
      'TR',
      admin(),
      'newMemberDays',
      { version: 3, reason: 'Sıfırla' },
      META,
    );
    expect(getMarketConfig('TR').newMemberDays).toBe(marketDefaults('TR').newMemberDays);
    expect(view.sections.find((s) => s.section === 'newMemberDays')).toMatchObject({
      override: null,
      version: 4,
    });
    const all = await t.settings.history('TR', undefined);
    expect(all.changes[0]).toMatchObject({ before: 10, after: null, reason: 'Sıfırla' });
    expect(all.changes[1]).toMatchObject({ revertOfId: changes[0]!.id, after: 10 });
    expect(t.db.auditLog.rows.map((r) => r.action)).toEqual([
      'settings.saved',
      'settings.saved',
      'settings.reverted',
      'settings.reset',
    ]);
    expect(
      await errorOf(t.settings.revert('TR', admin(), 'yok', { version: 4, reason: 'Yok' }, META)),
    ).toMatchObject({ key: 'settings.errors.changeNotFound', status: 404 });
    expect(await errorOf(t.settings.history('TR', 'currency'))).toMatchObject({
      key: 'settings.errors.sectionUnknown',
    });
  });

  it('başka örneğin kaydını yeniden yüklemede görür; herkese açık uç gizli bölümleri vermez', async () => {
    const t = setup();
    await t.db.marketSetting.create({
      data: {
        section: 'reviews',
        value: { minCount: 7 },
        version: 1,
        updatedById: ADMIN,
        updatedByMarket: 'TR',
      },
    });
    await t.db.marketSetting.create({
      data: {
        section: 'fraud',
        value: { reviewSlaHours: 12 },
        version: 1,
        updatedById: ADMIN,
        updatedByMarket: 'TR',
      },
    });
    await t.settings.reload('TR');
    expect(getMarketConfig('TR').reviews.minCount).toBe(7);
    const open = t.settings.publicOverrides('TR');
    expect(open.overrides).toEqual({ reviews: { minCount: 7 } });
    expect(open.updatedAt).not.toBeNull();
    expect(t.settings.publicOverrides('BG')).toEqual({ overrides: {}, updatedAt: null });
  });

  it('geçersiz kayıtlı bölüm atlanır, diğerleri uygulanır', async () => {
    const t = setup();
    await t.db.marketSetting.create({
      data: {
        section: 'listing',
        value: { durationDays: -1 },
        version: 1,
        updatedById: ADMIN,
        updatedByMarket: 'TR',
      },
    });
    await t.db.marketSetting.create({
      data: {
        section: 'newMemberDays',
        value: 11,
        version: 1,
        updatedById: ADMIN,
        updatedByMarket: 'TR',
      },
    });
    await t.settings.reload('TR');
    expect(getMarketConfig('TR').newMemberDays).toBe(11);
    expect(getMarketConfig('TR').listing.durationDays).toBe(LISTING.durationDays);
    const view = await t.settings.adminView('TR');
    expect(view.sections.find((s) => s.section === 'listing')).toMatchObject({ invalid: true });
  });

  it('çapraz kural bir bölüme bağlanamazsa bütün farklar bırakılır', () => {
    const result = applyStoredOverrides('TR', {
      trustWeights: { emailVerified: 90, phoneVerified: 90 },
    });
    expect(result).toEqual({ applied: {}, invalid: ['trustWeights'] });
  });

  it('veritabanı okunamazsa geçerli kayıt korunur', async () => {
    const t = setup();
    const broken = new MarketSettingsService(
      {
        db: () => ({ marketSetting: { findMany: () => Promise.reject(new Error('db yok')) } }),
      } as never,
      fakeRedisService().service as never,
      new AuditService(new PiiCrypto(testEnv())),
      testEnv(),
    );
    applyMarketOverrides('TR', { newMemberDays: 12 });
    await broken.reload('TR');
    expect(getMarketConfig('TR').newMemberDays).toBe(12);
    expect(t.settings).toBeDefined();
  });

  it('yayın gönderilemezse kayıt yine tamamlanır', async () => {
    const t = setup();
    const settings = new MarketSettingsService(
      memoryRouter().router as never,
      { ready: () => Promise.reject(new Error('redis yok')) } as never,
      new AuditService(new PiiCrypto(testEnv())),
      testEnv(),
    );
    await settings.save(
      'TR',
      admin(),
      'newMemberDays',
      { value: 9, version: 0, reason: 'Redis yok' },
      META,
    );
    expect(getMarketConfig('TR').newMemberDays).toBe(9);
    expect(t.redis.published).toEqual([]);
  });

  it('açılışta yükler, aralıkla yoklar ve kapanışta durur', async () => {
    vi.useFakeTimers();
    try {
      const t = setup();
      const reload = vi.spyOn(t.settings, 'reloadAll');
      const subscribe = vi
        .spyOn(t.settings as unknown as { subscribe: () => void }, 'subscribe')
        .mockImplementation(() => undefined);
      await t.settings.onModuleInit();
      expect(reload).toHaveBeenCalledTimes(1);
      expect(subscribe).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(SETTINGS_POLL_MS);
      expect(reload).toHaveBeenCalledTimes(2);
      t.settings.onModuleDestroy();
      await vi.advanceTimersByTimeAsync(SETTINGS_POLL_MS * 2);
      expect(reload).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
