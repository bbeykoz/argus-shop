import { decodeId } from '@argus/types';
import { strFromU8, unzipSync } from 'fflate';
import sharp from 'sharp';
import request from 'supertest';
import { AdsService } from '../src/ads/ads.service.js';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { FinanceReportsService } from '../src/finance-reports/finance-reports.service.js';
import { localDate } from '../src/orders/deadlines.js';
import { staffSession } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 8g (ADR-0059): yönetici doğrudan kampanya açar, görsel yükler ve yayına alır. Site yalnızca
 * doğrudan yerleri doldurur (reklam ağının yeri boş kalır); gösterim cihaz başına tekilleşir,
 * tıklama hedefe yönlendirir. Finans görevlisi reklam raporunu Excel olarak alır.
 */
const TR = 'tr.localhost';
const EPIN = stableId('category:digital.epin');

let h: Harness;
const db = () => h.databases.db('TR');
const http = () => request(h.app.getHttpServer());
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  h = await createHarness();
  await h.app.get(CatalogSeeder).seed('TR');
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
  h.app.get(AdsService).invalidate('TR');
});

const png = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#224488' } })
    .png()
    .toBuffer();

async function creative(
  auth: Record<string, string>,
  campaignId: string,
  format: string,
  [width, height]: readonly [number, number],
) {
  const image = await png(width, height);
  const ticket = await http()
    .post(`/v1/admin/tr/ads/campaigns/${campaignId}/creatives/upload-url`)
    .set(auth)
    .send({ contentType: 'image/png', size: image.length })
    .expect(201);
  h.storage.upload(ticket.body.key, new Uint8Array(image), 'image/png');
  return http().post(`/v1/admin/tr/ads/campaigns/${campaignId}/creatives`).set(auth).send({
    key: ticket.body.key,
    format,
    alt: 'Kış indirimi',
    targetUrl: 'https://oyun.example/kis?kaynak=argus',
  });
}

describe('reklam alanları', () => {
  it('kampanya, görsel, yayın; doğrudan yer dolar, ağ yeri boş; gösterim, tıklama ve rapor', async () => {
    const admin = bearer(await staffSession(h, 'yonetici@example.com', ['ADMIN'], ['TR']));
    const finance = bearer(await staffSession(h, 'finans@example.com', ['FINANCE'], ['TR']));
    await http().get('/v1/admin/tr/ads/campaigns').set(finance).expect(403);

    const today = localDate(new Date(), 'Europe/Istanbul');
    const body = {
      name: 'Kış kampanyası',
      advertiser: 'Örnek Oyun A.Ş.',
      payer: 'Örnek Ajans',
      contractRef: 'RK-2027-01',
      startDay: today,
      endDay: today,
      weight: 1,
      slots: ['HOME_TOP', 'CATEGORY_TOP'],
      categoryKeys: ['digital'],
    };
    // Reklam ağına ayrılmış yer kampanyaya verilemez.
    const network = await http()
      .post('/v1/admin/tr/ads/campaigns')
      .set(admin)
      .send({ ...body, slots: ['LISTING_SIDE'] })
      .expect(422);
    expect(network.body.code).toBe('admin.ads.errors.slot');

    const created = await http()
      .post('/v1/admin/tr/ads/campaigns')
      .set(admin)
      .send(body)
      .expect(201);
    const campaignId = created.body.id as string;
    expect(created.body).toMatchObject({ status: 'DRAFT', startDay: today, endDay: today });
    expect(created.body.missingFormats.sort()).toEqual(['BILLBOARD', 'LEADERBOARD']);
    const early = await http()
      .post(`/v1/admin/tr/ads/campaigns/${campaignId}/status`)
      .set(admin)
      .send({ status: 'ACTIVE' })
      .expect(409);
    expect(early.body.code).toBe('admin.ads.errors.missingCreatives');

    const wrong = await creative(admin, campaignId, 'BILLBOARD', [300, 250]);
    expect(wrong.status).toBe(422);
    expect(wrong.body.code).toBe('admin.ads.errors.imageSize');
    expect((await creative(admin, campaignId, 'BILLBOARD', [970, 250])).status).toBe(201);
    expect((await creative(admin, campaignId, 'LEADERBOARD', [1456, 180])).status).toBe(201);
    const detail = await http()
      .post(`/v1/admin/tr/ads/campaigns/${campaignId}/status`)
      .set(admin)
      .send({ status: 'ACTIVE' })
      .expect(200);
    expect(detail.body.status).toBe('ACTIVE');
    expect(detail.body.creatives[0].url).toMatch(/\/public\/ads\/tr\/[0-9a-f-]{36}\.webp$/);
    const audit = await db().auditLog.findMany({ where: { action: { startsWith: 'ads.' } } });
    expect(audit.map((a) => a.action).sort()).toEqual([
      'ads.campaign_created',
      'ads.campaign_status',
      'ads.creative_added',
      'ads.creative_added',
    ]);

    // Kategorisiz sayfada kategori hedefli kampanya çıkmaz; e-pin sayfasında çıkar.
    const plain = await http().get('/v1/ads?slots=HOME_TOP').set('Host', TR).expect(200);
    expect(plain.body.items.HOME_TOP).toEqual([]);
    const served = await http()
      .get(`/v1/ads?slots=HOME_TOP,LISTING_SIDE&category=${EPIN}`)
      .set('Host', TR)
      .expect(200);
    expect(served.headers['cache-control']).toBe('no-store');
    expect(Object.keys(served.body.items)).toEqual(['HOME_TOP']);
    const ad = served.body.items.HOME_TOP[0];
    expect(ad).toMatchObject({
      advertiser: 'Örnek Oyun A.Ş.',
      payer: 'Örnek Ajans',
      reasons: ['PLACEMENT', 'CATEGORY'],
      mobile: null,
    });

    // Gösterim: aynı cihaz bir kez; başka cihaz ayrıca.
    const impression = (device: string) =>
      http()
        .post('/v1/ads/impressions')
        .set('Host', TR)
        .set('X-Argus-Device', device)
        .send({ tokens: [ad.token] })
        .expect(202);
    expect((await impression('device-aaaaaaaaaaaaaaaa')).body.counted).toBe(1);
    expect((await impression('device-aaaaaaaaaaaaaaaa')).body.counted).toBe(0);
    expect((await impression('device-bbbbbbbbbbbbbbbb')).body.counted).toBe(1);
    const click = await http()
      .post('/v1/ads/clicks')
      .set('Host', TR)
      .set('X-Argus-Device', 'device-aaaaaaaaaaaaaaaa')
      .send({ token: ad.token })
      .expect(200);
    expect(click.body.url).toBe('https://oyun.example/kis?kaynak=argus');
    await http()
      .post('/v1/ads/clicks')
      .set('Host', TR)
      .send({ token: `${ad.token}x` })
      .expect(404);
    // Başka marketin sitesinde jeton geçmez.
    await http()
      .post('/v1/ads/clicks')
      .set('Host', 'bg.localhost')
      .send({ token: ad.token })
      .expect(404);

    const stats = await http()
      .get(`/v1/admin/tr/ads/campaigns/${campaignId}/stats`)
      .set(admin)
      .expect(200);
    expect(stats.body.items).toEqual([{ day: today, slot: 'HOME_TOP', impressions: 2, clicks: 1 }]);

    // Finans: reklam raporu.
    const report = await http()
      .post('/v1/admin/tr/finance-reports')
      .set(finance)
      .send({ kind: 'ADS', from: today, to: today, locale: 'tr' })
      .expect(202);
    const reports = h.app.get(FinanceReportsService);
    await reports.process('TR', decodeId(report.body.id)!.uuid);
    const row = await db().reportExport.findUniqueOrThrow({
      where: { id: decodeId(report.body.id)!.uuid },
    });
    expect(row).toMatchObject({ status: 'DONE', rowCount: 1 });
    const sheet = strFromU8(
      unzipSync(h.storage.binaries.get(row.fileKey!)!)['xl/worksheets/sheet1.xml']!,
    );
    expect(sheet).toContain('Kış kampanyası');
    expect(sheet).toContain('RK-2027-01');

    // Durdurulan kampanya seçilmez.
    await http()
      .post(`/v1/admin/tr/ads/campaigns/${campaignId}/status`)
      .set(admin)
      .send({ status: 'PAUSED' })
      .expect(200);
    const paused = await http()
      .get(`/v1/ads?slots=HOME_TOP&category=${EPIN}`)
      .set('Host', TR)
      .expect(200);
    expect(paused.body.items.HOME_TOP).toEqual([]);
  });
});
