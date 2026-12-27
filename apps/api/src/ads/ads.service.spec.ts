import { applyMarketOverrides, marketDefaults } from '@argus/config';
import { fakeRedisService } from '../../test/fake-redis.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import { verifyAdToken } from './ad-token.js';
import { AdsService, parseSlots } from './ads.service.js';

const SECRET = 'test-only-ad-token-secret-0123456789abc';
const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`;
const CATEGORY = id(50);
const TR = { market: 'TR' as const, locale: 'tr' as const };
const META = { ip: '203.0.113.5', userAgent: 'test', deviceId: 'device-0000000000001' };

const campaignRow = (n: number, overrides: Record<string, unknown> = {}) => ({
  id: id(n),
  name: `Kampanya ${n}`,
  advertiser: `Reklamveren ${n}`,
  payer: n === 1 ? 'Ajans' : null,
  weight: 1,
  status: 'ACTIVE',
  startsAt: new Date(Date.now() - 86_400_000),
  endsAt: new Date(Date.now() + 86_400_000),
  impressionCap: null,
  slots: ['HOME_TOP', 'DIGITAL_SQUARE_ABOVE', 'LISTING_SIDE'],
  categoryKeys: [],
  locales: [],
  creatives: [
    {
      id: id(100 + n),
      format: 'BILLBOARD',
      locale: null,
      imageKey: `public/ads/tr/${n}-b.webp`,
      alt: 'b',
    },
    {
      id: id(200 + n),
      format: 'MEDIUM_RECTANGLE',
      locale: null,
      imageKey: `public/ads/tr/${n}-r.webp`,
      alt: 'r',
    },
  ],
  ...overrides,
});

function setup(rows = [campaignRow(1), campaignRow(2)], totals: unknown[] = []) {
  const db = {
    adCampaign: { findMany: vi.fn(async () => rows) },
    adDailyStat: { groupBy: vi.fn(async () => totals) },
    adCreative: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === id(101)
          ? { targetUrl: 'https://reklamveren.example/kampanya', campaignId: id(1) }
          : null,
      ),
    },
    category: { findUnique: vi.fn(async () => ({ key: 'digital.epin' })) },
    $executeRaw: vi.fn(async () => 1),
  };
  const router = { db: () => db } as unknown as DatabaseRouter;
  const storage = { publicUrl: (key: string) => `https://cdn.example/${key}` };
  const redis = fakeRedisService();
  const service = new AdsService(
    router,
    storage as never,
    redis.service as never,
    {
      AD_TOKEN_SECRET: SECRET,
    } as never,
  );
  return { db, service, redis };
}

/** Kare yer varsayılanda kapalı; panelden açılmış gibi denenir. */
beforeEach(() => {
  applyMarketOverrides('TR', {
    ads: { slots: { ...marketDefaults('TR').ads.slots, DIGITAL_SQUARE_ABOVE: 'DIRECT' } },
  });
});
afterEach(() => applyMarketOverrides('TR', {}));

describe('AdsService', () => {
  it('yalnızca doğrudan yerleri doldurur; ağ yerine dokunmaz; kampanya sayfada tekrarlanmaz', async () => {
    const { service, db } = setup();
    const result = await service.serve(
      TR,
      ['HOME_TOP', 'LISTING_SIDE', 'DIGITAL_SQUARE_ABOVE'],
      null,
    );
    expect(Object.keys(result.items).sort()).toEqual(['DIGITAL_SQUARE_ABOVE', 'HOME_TOP']);
    const home = result.items.HOME_TOP!;
    expect(home).toHaveLength(1);
    expect(home[0]!.desktop.url).toMatch(/^https:\/\/cdn\.example\/public\/ads\/tr\/\d-b\.webp$/);
    expect(home[0]!.mobile).toBeNull();
    expect(home[0]!.desktop).toMatchObject({ width: 970, height: 250 });
    expect(home[0]!.reasons).toEqual(['PLACEMENT']);
    const squares = result.items.DIGITAL_SQUARE_ABOVE!;
    // İki kampanya var: biri bantta, kare yere kalan diğeri.
    expect(squares).toHaveLength(1);
    expect(squares[0]!.advertiser).not.toBe(home[0]!.advertiser);
    const payload = verifyAdToken(SECRET, home[0]!.token);
    expect(payload).toMatchObject({ market: 'TR', slot: 'HOME_TOP' });
    // Önbellek: ikinci istek veritabanına gitmez.
    await service.serve(TR, ['HOME_TOP'], null);
    expect(db.adCampaign.findMany).toHaveBeenCalledTimes(1);
    service.invalidate('TR');
    await service.serve(TR, ['HOME_TOP'], null);
    expect(db.adCampaign.findMany).toHaveBeenCalledTimes(2);
  });

  it('kapalı yer doldurulmaz; tek kampanya ana sayfanın iki yanında da çıkar', async () => {
    applyMarketOverrides('TR', {});
    const sides = campaignRow(1, {
      slots: ['HOME_LEFT', 'HOME_RIGHT', 'DIGITAL_SQUARE_ABOVE'],
      creatives: [
        {
          id: id(101),
          format: 'SKYSCRAPER',
          locale: null,
          imageKey: 'public/ads/tr/s.webp',
          alt: 's',
        },
      ],
    });
    const { service } = setup([sides]);
    const { items } = await service.serve(
      TR,
      ['HOME_LEFT', 'HOME_RIGHT', 'DIGITAL_SQUARE_ABOVE'],
      null,
    );
    expect(Object.keys(items)).toEqual(['HOME_LEFT', 'HOME_RIGHT']);
    expect(items.HOME_LEFT).toHaveLength(1);
    expect(items.HOME_RIGHT).toHaveLength(1);
  });

  it('başka yere ait kampanya, tek kampanyanın ikinci yanını boşaltmaz', async () => {
    const sides = campaignRow(1, {
      slots: ['HOME_LEFT', 'HOME_RIGHT'],
      creatives: [
        {
          id: id(101),
          format: 'SKYSCRAPER',
          locale: null,
          imageKey: 'public/ads/tr/s.webp',
          alt: 's',
        },
      ],
    });
    const { service } = setup([sides, campaignRow(2, { slots: ['DIGITAL_TOP'] })]);
    const { items } = await service.serve(TR, ['HOME_LEFT', 'HOME_RIGHT'], null);
    expect(items.HOME_LEFT).toHaveLength(1);
    expect(items.HOME_RIGHT).toHaveLength(1);
  });

  it('kategori hedefi sayfanın kategorisiyle; gösterim tavanı dolan kampanya seçilmez', async () => {
    const rows = [
      campaignRow(1, { categoryKeys: ['digital'], impressionCap: 5 }),
      campaignRow(2, { categoryKeys: ['vehicles'] }),
    ];
    const { service } = setup(rows, [{ campaignId: id(1), _sum: { impressions: 3 } }]);
    const result = await service.serve(TR, ['HOME_TOP'], CATEGORY);
    expect(result.items.HOME_TOP?.[0]?.advertiser).toBe('Reklamveren 1');
    expect(result.items.HOME_TOP?.[0]?.reasons).toEqual(['PLACEMENT', 'CATEGORY']);
    const full = setup(rows, [{ campaignId: id(1), _sum: { impressions: 5 } }]);
    expect((await full.service.serve(TR, ['HOME_TOP'], CATEGORY)).items.HOME_TOP).toEqual([]);
    expect((await full.service.serve(TR, ['HOME_TOP'], 'not-a-uuid')).items.HOME_TOP).toEqual([]);
  });

  it('gösterim cihaz başına tekilleşir; geçersiz ve başka marketin jetonu sayılmaz', async () => {
    const { service, db } = setup();
    const { items } = await service.serve(TR, ['HOME_TOP'], null);
    const token = items.HOME_TOP![0]!.token;
    expect(await service.impressions(TR, [token, 'bozuk.jeton'], META)).toEqual({ counted: 1 });
    expect(await service.impressions(TR, [token], META)).toEqual({ counted: 0 });
    expect(
      await service.impressions(TR, [token], { ...META, deviceId: 'device-0000000000002' }),
    ).toEqual({
      counted: 1,
    });
    expect(await service.impressions({ market: 'BG', locale: 'bg' }, [token], META)).toEqual({
      counted: 0,
    });
    expect(db.$executeRaw).toHaveBeenCalledTimes(2);
  });

  it('Redis yoksa sayım yapılmaz (kapalı başarısızlık)', async () => {
    const { service, db } = setup();
    const broken = new AdsService(
      { db: () => db } as never,
      { publicUrl: (k: string) => k } as never,
      { ready: async () => Promise.reject(new Error('down')) } as never,
      { AD_TOKEN_SECRET: SECRET } as never,
    );
    const { items } = await service.serve(TR, ['HOME_TOP'], null);
    expect(await broken.impressions(TR, [items.HOME_TOP![0]!.token], META)).toEqual({ counted: 0 });
    expect(db.$executeRaw).not.toHaveBeenCalled();
  });

  it('tıklama hedef adresi sunucudan okunur; kısa sürede tekrar tıklama bir kez sayılır', async () => {
    const { service, db } = setup([campaignRow(1)]);
    const { items } = await service.serve(TR, ['HOME_TOP'], null);
    const token = items.HOME_TOP![0]!.token;
    expect(await service.click(TR, token, META)).toEqual({
      url: 'https://reklamveren.example/kampanya',
    });
    await service.click(TR, token, META);
    expect(db.$executeRaw).toHaveBeenCalledTimes(1);
    expect(await service.click(TR, 'bozuk', META)).toBeNull();
    db.adCreative.findUnique.mockResolvedValueOnce(null);
    expect(await service.click(TR, token, META)).toBeNull();
  });

  it('yer listesi: bilinmeyenler atılır, en çok 10', () => {
    expect(parseSlots('HOME_TOP, NOPE,SITE_POPUP')).toEqual(['HOME_TOP', 'SITE_POPUP']);
    expect(parseSlots(undefined)).toEqual([]);
    expect(parseSlots(Array(12).fill('HOME_TOP').join(','))).toHaveLength(10);
  });
});
