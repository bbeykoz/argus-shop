import type { AuthUser } from '../auth/auth.types.js';
import {
  AdsAdminController,
  AdsController,
  campaignSchema,
  creativeSchema,
  impressionsSchema,
} from './ads.controller.js';

const CTX = { market: 'TR' as const, locale: 'tr' as const };
const META = { ip: '203.0.113.5', userAgent: 'test' };
const USER = { userId: 'u', publicId: 'tr_u', market: 'TR', sessionId: 's' } as AuthUser;

describe('AdsController', () => {
  it('yer listesi ve kategori ayrıştırılır; tıklama bulunamazsa 404', async () => {
    const ads = {
      serve: vi.fn(async () => ({ items: {} })),
      impressions: vi.fn(async () => ({ counted: 1 })),
      click: vi.fn(async () => null),
    };
    const controller = new AdsController(ads as never);
    await controller.serve(CTX, 'HOME_TOP,NOPE', 'x'.repeat(41));
    expect(ads.serve).toHaveBeenCalledWith(CTX, ['HOME_TOP'], null);
    await controller.serve(CTX, 'SITE_POPUP', 'kategori');
    expect(ads.serve).toHaveBeenLastCalledWith(CTX, ['SITE_POPUP'], 'kategori');
    await controller.impressions(CTX, { tokens: ['t'.repeat(30)] }, META);
    await expect(controller.click(CTX, { token: 't'.repeat(30) }, META)).rejects.toMatchObject({
      key: 'common.errors.notFound',
    });
    ads.click.mockResolvedValueOnce({ url: 'https://a.example' } as never);
    expect(await controller.click(CTX, { token: 't'.repeat(30) }, META)).toEqual({
      url: 'https://a.example',
    });
  });

  it('şemalar: jeton sayısı, kampanya alanları, görsel biçimi', () => {
    expect(impressionsSchema.safeParse({ tokens: [] }).success).toBe(false);
    expect(impressionsSchema.safeParse({ tokens: Array(11).fill('t'.repeat(30)) }).success).toBe(
      false,
    );
    const campaign = {
      name: 'Kış',
      advertiser: 'Örnek A.Ş.',
      payer: '',
      startDay: '2027-01-01',
      endDay: '2027-01-31',
      weight: 1,
      slots: ['HOME_TOP'],
    };
    const parsed = campaignSchema.parse(campaign);
    expect(parsed.payer).toBeNull();
    expect(parsed.endDay).toBe('2027-01-31');
    expect(parsed.categoryKeys).toEqual([]);
    expect(campaignSchema.safeParse({ ...campaign, endDay: '2026-12-31' }).success).toBe(false);
    expect(campaignSchema.safeParse({ ...campaign, endDay: campaign.startDay }).success).toBe(true);
    expect(campaignSchema.safeParse({ ...campaign, slots: ['NOPE'] }).success).toBe(false);
    expect(campaignSchema.safeParse({ ...campaign, weight: 101 }).success).toBe(false);
    expect(
      creativeSchema.safeParse({
        key: 'uploads/ads/tr/x/a.png',
        format: 'GIANT',
        alt: 'a b',
        targetUrl: 'https://a.example',
      }).success,
    ).toBe(false);
  });
});

describe('AdsAdminController', () => {
  it('market büyük harfe çevrilir; durum ve sayfa süzülür', async () => {
    const service = {
      options: vi.fn(),
      list: vi.fn(),
      create: vi.fn(),
      detail: vi.fn(),
      update: vi.fn(),
      setStatus: vi.fn(),
      createUpload: vi.fn(),
      addCreative: vi.fn(),
      removeCreative: vi.fn(),
      stats: vi.fn(),
    };
    const controller = new AdsAdminController(service as never);
    controller.options('tr');
    controller.list('tr', 'PAUSED', '2');
    controller.list('tr', 'NOPE', '-1');
    expect(service.options).toHaveBeenCalledWith('TR');
    expect(service.list.mock.calls).toEqual([
      ['TR', 'PAUSED', 2],
      ['TR', null, 0],
    ]);
    controller.create('tr', {} as never, USER, META);
    controller.detail('tr', 'tr_x');
    controller.update('tr', 'tr_x', {} as never, USER, META);
    controller.status('tr', 'tr_x', { status: 'PAUSED' }, USER, META);
    controller.upload('tr', 'tr_x', { contentType: 'image/png', size: 10 });
    controller.addCreative('tr', 'tr_x', {} as never, USER, META);
    controller.removeCreative('tr', 'tr_x', 'tr_y', USER, META);
    controller.stats('tr', 'tr_x');
    expect(service.setStatus).toHaveBeenCalledWith('TR', 'tr_x', 'PAUSED', USER, META);
    expect(service.removeCreative).toHaveBeenCalledWith('TR', 'tr_x', 'tr_y', USER, META);
    expect(service.stats).toHaveBeenCalledWith('TR', 'tr_x');
  });
});
