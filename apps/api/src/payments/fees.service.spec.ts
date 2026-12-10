import { getMarketConfig, quoteOrder } from '@argus/config';
import { encodeId, money } from '@argus/types';
import { memoryRouter } from '../../test/memory-db.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import { testEnv } from '../test-env.js';
import { FEE_CACHE_MS, FeesService } from './fees.service.js';

const ADMIN = '0193a5b2-7c1e-7f00-8a00-000000000001';
const META = { ip: '127.0.0.1', userAgent: 'vitest' };
const admin = (market: 'TR' | 'BG' = 'TR'): AuthUser => ({
  userId: ADMIN,
  publicId: encodeId(market, ADMIN),
  market,
  sessionId: ADMIN,
});
const TR = getMarketConfig('TR').payments;

async function setup() {
  const { dbs, router } = memoryRouter();
  const databases = router as unknown as DatabaseRouter;
  const fees = new FeesService(databases, new AuditService(new PiiCrypto(testEnv())));
  for (const key of ['digital', 'digital.gameAccount', 'fashion']) {
    await dbs.TR.category.create({ data: { key, listingType: 'PHYSICAL' } as never });
  }
  return { db: dbs.TR, fees };
}

describe('FeesService (Faz 6f)', () => {
  it('panelde istisna yoksa yapılandırma; kayıt sonrası yeni hesapta panel oranı', async () => {
    const t = await setup();
    expect(await t.fees.table('TR')).toEqual({
      fees: TR.fees,
      categoryFees: TR.categoryFees,
      mediatedCategoryFees: TR.mediatedCategoryFees,
    });
    await t.fees.save(
      'TR',
      admin(),
      { categoryKey: 'digital.gameAccount', mediated: true, rule: { sellerCommissionBps: 1_200 } },
      META,
    );
    const view = await t.fees.save(
      'TR',
      admin(),
      { categoryKey: null, mediated: false, rule: { sellerCommissionBps: 450 } },
      META,
    );
    expect(view.config.fees.sellerCommissionBps).toBe(500);
    expect(view.effective.fees.sellerCommissionBps).toBe(450);
    expect(view.overrides).toMatchObject([
      { categoryKey: null, mediated: false, rule: { sellerCommissionBps: 450 } },
      { categoryKey: 'digital.gameAccount', mediated: true, rule: { sellerCommissionBps: 1_200 } },
    ]);
    const payments = await t.fees.payments('TR');
    const item = { item: money(100_000, 'TRY'), shipping: money(0, 'TRY') };
    const quote = (categoryKeys: string[], mediated = false) =>
      quoteOrder(payments, { ...item, shippingPayer: 'BUYER', categoryKeys, mediated })
        .sellerCommission.amountMinor;
    expect(quote(['fashion'])).toBe(4_500);
    expect(quote(['digital', 'digital.gameAccount'])).toBe(6_000);
    expect(quote(['digital', 'digital.gameAccount'], true)).toBe(12_000);
  });

  it('aynı anahtara yeni kayıt öncekinin yerine geçer; geçmiş denetim kaydında', async () => {
    const t = await setup();
    const target = { categoryKey: 'fashion', mediated: false };
    await t.fees.save('TR', admin(), { ...target, rule: { sellerCommissionBps: 300 } }, META);
    const view = await t.fees.save(
      'TR',
      admin(),
      { ...target, rule: { buyerServiceFeeBps: 100 } },
      META,
    );
    expect(view.overrides).toMatchObject([{ rule: { buyerServiceFeeBps: 100 } }]);
    expect(view.effective.categoryFees.fashion).toEqual({ buyerServiceFeeBps: 100 });
    // Aynı milisaniyedeki kayıtların sırası taklit veritabanında kimliğe bağlı.
    expect(view.history).toHaveLength(2);
    expect(view.history.map((h) => h.metadata)).toEqual(
      expect.arrayContaining([
        {
          categoryKey: 'fashion',
          mediated: false,
          before: { sellerCommissionBps: 300 },
          after: { buyerServiceFeeBps: 100 },
        },
        {
          categoryKey: 'fashion',
          mediated: false,
          before: null,
          after: { sellerCommissionBps: 300 },
        },
      ]),
    );

    const removed = await t.fees.remove('TR', admin('BG'), target, META);
    expect(removed.overrides).toEqual([]);
    expect(removed.history.find((h) => h.action === 'fees.override_deleted')).toMatchObject({
      action: 'fees.override_deleted',
      actorId: ADMIN,
      metadata: { before: { buyerServiceFeeBps: 100 }, after: null, actorMarket: 'BG' },
    });
    await expect(t.fees.remove('TR', admin(), target, META)).rejects.toMatchObject({
      key: 'payment.errors.feeOverrideNotFound',
    });
  });

  it('doğrulama: genel kuralda aracılık yok, bilinmeyen kategori, boş kural, alt > üst sınır', async () => {
    const t = await setup();
    const save = (input: Parameters<FeesService['save']>[2]) =>
      t.fees.save('TR', admin(), input, META);
    await expect(
      save({ categoryKey: null, mediated: true, rule: { sellerCommissionBps: 1 } }),
    ).rejects.toMatchObject({ key: 'common.errors.validation' });
    await expect(
      save({ categoryKey: 'nope', mediated: false, rule: { sellerCommissionBps: 1 } }),
    ).rejects.toMatchObject({ key: 'catalog.errors.categoryNotFound' });
    await expect(save({ categoryKey: 'fashion', mediated: false, rule: {} })).rejects.toMatchObject(
      { key: 'common.errors.validation' },
    );
    await expect(
      save({
        categoryKey: 'fashion',
        mediated: false,
        rule: { sellerCommissionMinMinor: 5_000, sellerCommissionMaxMinor: 1_000 },
      }),
    ).rejects.toMatchObject({ key: 'payment.errors.feeRangeInvalid' });
    expect(await t.db.feeOverride.count({})).toBe(0);
  });

  it('önbellek: başka örneğin yazdığı kayıt süre dolunca görünür', async () => {
    const t = await setup();
    const now = Date.now();
    expect((await t.fees.table('TR', now)).fees.sellerCommissionBps).toBe(500);
    await t.db.feeOverride.create({
      data: {
        categoryKey: '',
        mediated: false,
        rule: { sellerCommissionBps: 700 },
        updatedById: ADMIN,
        updatedByMarket: 'TR',
      },
    });
    expect((await t.fees.table('TR', now + 1)).fees.sellerCommissionBps).toBe(500);
    expect((await t.fees.table('TR', now + FEE_CACHE_MS)).fees.sellerCommissionBps).toBe(700);
  });
});
