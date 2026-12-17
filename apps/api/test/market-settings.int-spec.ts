import { getMarketConfig, marketDefaults } from '@argus/config';
import request from 'supertest';
import { MarketSettingsService } from '../src/settings/market-settings.service.js';
import { staffSession } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 8l uçtan uca: panelden düzenlenen market ayarları (ADR-0064). Kaydet, çakışma, kilitli
 * alan, geçmiş, geri alma, sıfırlama, yetki, herkese açık farklar ve Redis yayınıyla başka API
 * örneğine yayılma (gerçek veritabanı ve Redis).
 */
const TR = 'tr.localhost';
const BG = 'bg.localhost';

let h: Harness;
let other: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (token: string, host = TR) => ({ Authorization: `Bearer ${token}`, Host: host });
const LISTING = marketDefaults('TR').listing;

beforeAll(async () => {
  h = await createHarness();
  // İkinci API örneği: aynı veritabanı ve Redis, kendi aboneliği.
  other = await createHarness();
});
afterAll(async () => {
  await other.close();
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

describe('Market ayarları', () => {
  it('kaydet, çakışma, geçmiş, geri al, sıfırla ve yayılma', async () => {
    const adminToken = await staffSession(h, 'yonetici@example.com', ['ADMIN'], ['TR']);
    const view = await http().get('/v1/admin/tr/settings').set(bearer(adminToken)).expect(200);
    const listing = view.body.sections.find((s: { section: string }) => s.section === 'listing');
    expect(listing).toMatchObject({ version: 0, override: null, public: true });
    expect(listing.schema.type).toBe('object');

    const saved = await http()
      .put('/v1/admin/tr/settings/listing')
      .set(bearer(adminToken))
      .send({ value: { ...LISTING, durationDays: 45 }, version: 0, reason: 'Yılbaşı dönemi' })
      .expect(200);
    expect(
      saved.body.sections.find((s: { section: string }) => s.section === 'listing'),
    ).toMatchObject({ version: 1, override: { durationDays: 45 } });
    expect(getMarketConfig('TR').listing.durationDays).toBe(45);

    // Diğer örnek Redis yayınıyla yeniden yükler (yoklama aralığını beklemeden).
    const otherSettings = other.app.get(MarketSettingsService);
    await vi.waitFor(
      () =>
        expect(otherSettings.publicOverrides('TR').overrides).toEqual({
          listing: { durationDays: 45 },
        }),
      { timeout: 5_000, interval: 50 },
    );

    // Aynı sürümle ikinci kayıt: çakışma.
    const stale = await http()
      .put('/v1/admin/tr/settings/listing')
      .set(bearer(adminToken))
      .send({ value: { ...LISTING, durationDays: 60 }, version: 0, reason: 'Eski sayfa' })
      .expect(409);
    expect(stale.body.code).toBe('settings.errors.versionConflict');

    // Kilitli alan ve geçersiz değer: alan yoluyla 422.
    const locked = await http()
      .put('/v1/admin/tr/settings/payments')
      .set(bearer(adminToken))
      .send({
        value: { ...marketDefaults('TR').payments, provider: 'mangopay' },
        version: 0,
        reason: 'Sağlayıcı değişimi',
      })
      .expect(422);
    expect(locked.body.fields).toEqual([{ field: 'payments.provider', code: 'locked' }]);
    await http()
      .put('/v1/admin/tr/settings/listing')
      .set(bearer(adminToken))
      .send({ value: { ...LISTING, durationDays: 0 }, version: 1, reason: 'Hatalı' })
      .expect(422);

    const history = await http()
      .get('/v1/admin/tr/settings/history?section=listing')
      .set(bearer(adminToken))
      .expect(200);
    expect(history.body.changes).toMatchObject([
      { section: 'listing', before: null, after: { durationDays: 45 }, reason: 'Yılbaşı dönemi' },
    ]);

    await http()
      .post(`/v1/admin/tr/settings/changes/${history.body.changes[0].id}/revert`)
      .set(bearer(adminToken))
      .send({ version: 1, reason: 'Kampanya bitti' })
      .expect(201);
    expect(getMarketConfig('TR').listing.durationDays).toBe(LISTING.durationDays);

    await http()
      .put('/v1/admin/tr/settings/reviews')
      .set(bearer(adminToken))
      .send({ value: { ...marketDefaults('TR').reviews, minCount: 9 }, version: 0, reason: 'Eşik' })
      .expect(200);
    const open = await http().get('/v1/markets/tr/settings').set('Host', TR).expect(200);
    expect(open.body.overrides).toEqual({ reviews: { minCount: 9 } });
    await http().get('/v1/markets/xx/settings').set('Host', TR).expect(404);

    await http()
      .post('/v1/admin/tr/settings/reviews/reset')
      .set(bearer(adminToken))
      .send({ version: 1, reason: 'Varsayılana dön' })
      .expect(201);
    expect(getMarketConfig('TR').reviews.minCount).toBe(marketDefaults('TR').reviews.minCount);

    const rows = await h.databases.db('TR').marketSettingChange.count();
    expect(rows).toBe(4);
    const audit = await h.databases.db('TR').auditLog.findMany({
      where: { action: { startsWith: 'settings.' } },
      orderBy: { createdAt: 'asc' },
    });
    expect(audit.map((a) => a.action)).toEqual([
      'settings.saved',
      'settings.reverted',
      'settings.saved',
      'settings.reset',
    ]);
    // BG veritabanına yazılmadı.
    expect(await h.databases.db('BG').marketSetting.count()).toBe(0);
  });

  it('yalnızca ADMIN; FINANCE ve başka marketin yöneticisi giremez', async () => {
    const finance = await staffSession(h, 'finans@example.com', ['FINANCE'], ['TR']);
    await http().get('/v1/admin/tr/settings').set(bearer(finance)).expect(403);
    const bgAdmin = await staffSession(h, 'bg-yonetici@example.com', ['ADMIN'], ['BG']);
    await http().get('/v1/admin/tr/settings').set(bearer(bgAdmin, BG)).expect(403);
    await http().get('/v1/admin/bg/settings').set(bearer(bgAdmin, BG)).expect(200);
    await http().get('/v1/admin/tr/settings').set('Host', TR).expect(401);
  });
});
