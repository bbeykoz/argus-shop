import { applyMarketOverrides, marketDefaults } from '@argus/config';
import { encodeId } from '@argus/types';
import sharp from 'sharp';
import type { AuthUser } from '../auth/auth.types.js';
import {
  AdsAdminService,
  fitsFormat,
  targetUrlProblem,
  type CampaignInput,
} from './ads-admin.service.js';

const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`;
const CAMPAIGN = id(1);
const PUBLIC = encodeId('TR', CAMPAIGN);
const STAFF: AuthUser = {
  userId: id(9),
  publicId: encodeId('TR', id(9)),
  market: 'TR',
  sessionId: id(99),
};
const META = { ip: '203.0.113.5', userAgent: 'test' };
const UPLOAD = `uploads/ads/tr/${CAMPAIGN}/a.png`;

const input = (overrides: Partial<CampaignInput> = {}): CampaignInput => ({
  name: 'Kış kampanyası',
  advertiser: 'Örnek Oyun A.Ş.',
  payer: 'Örnek Ajans',
  contractRef: 'RK-2027-01',
  startDay: '2027-01-01',
  endDay: '2027-01-31',
  weight: 2,
  impressionCap: null,
  slots: ['HOME_TOP', 'DIGITAL_SQUARE_ABOVE'],
  categoryKeys: [],
  locales: ['tr'],
  ...overrides,
});

const png = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#3355aa' } })
    .png()
    .toBuffer();

function setup(
  campaign: Record<string, unknown> | null = {
    id: CAMPAIGN,
    status: 'DRAFT',
    slots: ['HOME_TOP', 'DIGITAL_SQUARE_ABOVE'],
  },
) {
  const creatives: Record<string, unknown>[] = [];
  const row = campaign && {
    name: 'Kış kampanyası',
    advertiser: 'Örnek Oyun A.Ş.',
    payer: null,
    contractRef: null,
    startsAt: new Date('2027-01-01T00:00:00Z'),
    endsAt: new Date('2027-02-01T00:00:00Z'),
    weight: 1,
    impressionCap: null,
    categoryKeys: [],
    locales: [],
    createdAt: new Date('2026-12-30T00:00:00Z'),
    ...campaign,
  };
  const db = {
    adCampaign: {
      findUnique: vi.fn(async () => row),
      findMany: vi.fn(async () => (row ? [row] : [])),
      count: vi.fn(async () => (row ? 1 : 0)),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        ...row,
        ...data,
        id: CAMPAIGN,
      })),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) =>
        Object.assign(row!, data),
      ),
    },
    adCreative: {
      findMany: vi.fn(async () => creatives.filter((c) => !c.removedAt)),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        creatives.push({ createdAt: new Date(), removedAt: null, ...data });
        return data;
      }),
      updateMany: vi.fn(async ({ where }: { where: { id: string } }) => {
        const found = creatives.find((c) => c.id === where.id && !c.removedAt);
        if (found) found.removedAt = new Date();
        return { count: found ? 1 : 0 };
      }),
    },
    adDailyStat: { groupBy: vi.fn(async (_args?: unknown): Promise<unknown[]> => []) },
    category: { count: vi.fn(async () => 1) },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(db)),
  };
  let object: Buffer | null = null;
  const storage = {
    createUpload: vi.fn(async (key: string) => ({ key, uploadUrl: `https://s3/${key}` })),
    head: vi.fn(async () =>
      object ? { contentType: 'image/png', size: object.length } : undefined,
    ),
    get: vi.fn(async () => new Uint8Array(object!)),
    put: vi.fn(async () => undefined),
    delete: vi.fn(async () => undefined),
    publicUrl: (key: string) => `https://cdn.example/${key}`,
  };
  const audit = { record: vi.fn(async () => undefined) };
  const blocklist = {
    match: vi.fn(async (host: string) => (host === 'kotu.example' ? host : null)),
  };
  const ads = { invalidate: vi.fn() };
  const service = new AdsAdminService(
    { db: () => db } as never,
    storage as never,
    audit as never,
    blocklist as never,
    ads as never,
  );
  return {
    db,
    storage,
    audit,
    ads,
    service,
    creatives,
    upload: (buffer: Buffer) => {
      object = buffer;
    },
  };
}

/** Kare yer varsayılanda kapalı; panelden açılmış gibi denenir. */
beforeEach(() => {
  applyMarketOverrides('TR', {
    ads: { slots: { ...marketDefaults('TR').ads.slots, DIGITAL_SQUARE_ABOVE: 'DIRECT' } },
  });
});
afterEach(() => applyMarketOverrides('TR', {}));

describe('AdsAdminService', () => {
  it('biçim: tam boyut ya da iki katı; hedef adres yalnızca https', () => {
    expect(fitsFormat('BILLBOARD', 970, 250)).toBe(true);
    expect(fitsFormat('BILLBOARD', 1940, 500)).toBe(true);
    expect(fitsFormat('BILLBOARD', 971, 250)).toBe(false);
    expect(targetUrlProblem('https://ornek.example/a?b=1')).toBeNull();
    expect(targetUrlProblem('http://ornek.example')).toBe('invalid');
    expect(targetUrlProblem('https://user:pass@ornek.example')).toBe('invalid');
    expect(targetUrlProblem('javascript:alert(1)')).toBe('invalid');
  });

  it('seçenekler yalnızca doğrudan yerleri sunar; ağ yerleri ayrı listelenir', () => {
    const { service } = setup();
    const options = service.options('TR');
    expect(options.slots.map((s) => s.slot)).not.toContain('LISTING_SIDE');
    expect(options.slots.find((s) => s.slot === 'HOME_TOP')).toMatchObject({
      desktop: 'BILLBOARD',
      mobile: 'MOBILE_BANNER',
    });
    expect(options.networkSlots).toEqual(['LISTING_SIDE', 'DIGITAL_LEFT', 'DIGITAL_RIGHT']);
  });

  it('kampanya oluşturma doğrular ve denetim kaydına yazar', async () => {
    const { service, db, audit } = setup();
    await expect(
      service.create('TR', input({ slots: ['LISTING_SIDE'] }), STAFF, META),
    ).rejects.toMatchObject({
      key: 'admin.ads.errors.slot',
    });
    await expect(
      service.create('TR', input({ locales: ['de'] }), STAFF, META),
    ).rejects.toMatchObject({
      key: 'admin.ads.errors.locale',
    });
    await expect(
      service.create('TR', input({ endDay: '2026-12-01' }), STAFF, META),
    ).rejects.toMatchObject({ key: 'admin.ads.errors.period' });
    db.category.count.mockResolvedValueOnce(0);
    await expect(
      service.create('TR', input({ categoryKeys: ['yok'] }), STAFF, META),
    ).rejects.toMatchObject({ key: 'admin.ads.errors.category' });
    const created = await service.create('TR', input({ payer: '' }), STAFF, META);
    expect(created.id).toBe(PUBLIC);
    expect(db.adCampaign.create.mock.calls[0]![0].data).toMatchObject({
      payer: null,
      createdById: STAFF.userId,
      // İstanbul (UTC+3): 1 Ocak 00:00 → 31 Aralık 21:00 UTC; bitiş 1 Şubat'ın başı.
      startsAt: new Date('2026-12-31T21:00:00Z'),
      endsAt: new Date('2027-01-31T21:00:00Z'),
      slots: ['HOME_TOP', 'DIGITAL_SQUARE_ABOVE'],
    });
    expect(audit.record).toHaveBeenCalledWith(
      db,
      'TR',
      expect.objectContaining({ action: 'ads.campaign_created' }),
    );
  });

  it('görsel: boyut biçime uymalı; WebP olarak herkese açık depoya; sahte alan adı reddedilir', async () => {
    const { service, storage, upload, ads, creatives } = setup();
    const creative = {
      key: UPLOAD,
      format: 'BILLBOARD' as const,
      alt: 'Kış indirimi',
      targetUrl: 'https://oyun.example/kis',
    };
    await expect(
      service.addCreative(
        'TR',
        PUBLIC,
        { ...creative, targetUrl: 'https://kotu.example/x' },
        STAFF,
        META,
      ),
    ).rejects.toMatchObject({ key: 'admin.ads.errors.targetUrl' });
    await expect(
      service.addCreative(
        'TR',
        PUBLIC,
        { ...creative, key: 'uploads/ads/tr/other/a.png' },
        STAFF,
        META,
      ),
    ).rejects.toMatchObject({ key: 'admin.ads.errors.image' });
    upload(await png(300, 250));
    await expect(service.addCreative('TR', PUBLIC, creative, STAFF, META)).rejects.toMatchObject({
      key: 'admin.ads.errors.imageSize',
    });
    upload(Buffer.from('not an image'));
    await expect(service.addCreative('TR', PUBLIC, creative, STAFF, META)).rejects.toMatchObject({
      key: 'admin.ads.errors.image',
    });
    upload(await png(1940, 500));
    const detail = await service.addCreative('TR', PUBLIC, creative, STAFF, META);
    expect(storage.put).toHaveBeenCalledWith(
      expect.stringMatching(/^public\/ads\/tr\/[0-9a-f-]{36}\.webp$/),
      expect.any(Uint8Array),
      'image/webp',
      'public, max-age=31536000, immutable',
    );
    expect(storage.delete).toHaveBeenCalledWith(UPLOAD);
    expect(creatives[0]).toMatchObject({ width: 1940, height: 500, format: 'BILLBOARD' });
    expect(detail.creatives).toHaveLength(1);
    expect(detail.missingFormats).toEqual(['MEDIUM_RECTANGLE']);
    expect(ads.invalidate).toHaveBeenCalledWith('TR');
  });

  it('yayına alma her yerin biçiminde görsel ister; arşiv geri açılmaz', async () => {
    const { service, upload } = setup();
    await expect(service.setStatus('TR', PUBLIC, 'ACTIVE', STAFF, META)).rejects.toMatchObject({
      key: 'admin.ads.errors.missingCreatives',
    });
    for (const [format, w, h] of [
      ['BILLBOARD', 970, 250],
      ['MEDIUM_RECTANGLE', 300, 250],
    ] as const) {
      upload(await png(w, h));
      await service.addCreative(
        'TR',
        PUBLIC,
        { key: UPLOAD, format, alt: 'Reklam', targetUrl: 'https://oyun.example' },
        STAFF,
        META,
      );
    }
    expect((await service.setStatus('TR', PUBLIC, 'ACTIVE', STAFF, META)).status).toBe('ACTIVE');
    expect((await service.setStatus('TR', PUBLIC, 'ARCHIVED', STAFF, META)).status).toBe(
      'ARCHIVED',
    );
    await expect(service.setStatus('TR', PUBLIC, 'ACTIVE', STAFF, META)).rejects.toMatchObject({
      key: 'admin.ads.errors.archived',
    });
    await expect(service.update('TR', PUBLIC, input(), STAFF, META)).rejects.toMatchObject({
      key: 'admin.ads.errors.archived',
    });
  });

  it('görsel kaldırma; başka marketin veya bilinmeyen kimlik 404', async () => {
    const { service, upload, creatives } = setup();
    upload(await png(970, 250));
    await service.addCreative(
      'TR',
      PUBLIC,
      { key: UPLOAD, format: 'BILLBOARD', alt: 'Reklam', targetUrl: 'https://oyun.example' },
      STAFF,
      META,
    );
    const creativeId = encodeId('TR', creatives[0]!.id as string);
    expect((await service.removeCreative('TR', PUBLIC, creativeId, STAFF, META)).creatives).toEqual(
      [],
    );
    await expect(
      service.removeCreative('TR', PUBLIC, creativeId, STAFF, META),
    ).rejects.toMatchObject({
      key: 'common.errors.notFound',
    });
    await expect(
      service.removeCreative('TR', PUBLIC, encodeId('BG', id(5)), STAFF, META),
    ).rejects.toMatchObject({ key: 'common.errors.notFound' });
    await expect(service.detail('TR', encodeId('BG', CAMPAIGN))).rejects.toMatchObject({
      key: 'common.errors.notFound',
    });
    const missing = setup(null);
    await expect(missing.service.detail('TR', PUBLIC)).rejects.toMatchObject({
      key: 'common.errors.notFound',
    });
  });

  it('liste, yükleme adresi ve günlük istatistik', async () => {
    const { service, db, storage } = setup();
    db.adDailyStat.groupBy
      .mockResolvedValueOnce([{ campaignId: CAMPAIGN, _sum: { impressions: 40, clicks: 2 } }])
      .mockResolvedValueOnce([
        {
          day: new Date('2027-01-05T00:00:00Z'),
          slot: 'HOME_TOP',
          _sum: { impressions: 40, clicks: 2 },
        },
      ]);
    const list = await service.list('TR', null, 0);
    expect(list).toMatchObject({
      hasMore: false,
      items: [{ id: PUBLIC, impressions: 40, clicks: 2 }],
    });
    expect((db.adCampaign.findMany.mock.calls[0] as unknown[])[0]).toMatchObject({
      where: { status: { not: 'ARCHIVED' } },
    });
    expect((await service.stats('TR', PUBLIC)).items).toEqual([
      { day: '2027-01-05', slot: 'HOME_TOP', impressions: 40, clicks: 2 },
    ]);
    await service.createUpload('TR', PUBLIC, 'image/png', 1000);
    expect(storage.createUpload).toHaveBeenCalledWith(
      expect.stringMatching(new RegExp(`^uploads/ads/tr/${CAMPAIGN}/[0-9a-f-]{36}\\.png$`)),
      'image/png',
      1000,
    );
    await expect(service.createUpload('TR', PUBLIC, 'image/gif', 1000)).rejects.toMatchObject({
      key: 'admin.ads.errors.image',
    });
    await expect(
      service.createUpload('TR', PUBLIC, 'image/png', 3 * 1024 * 1024),
    ).rejects.toMatchObject({
      key: 'admin.ads.errors.image',
    });
  });
});
