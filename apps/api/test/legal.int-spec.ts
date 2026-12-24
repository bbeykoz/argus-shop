import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { LegalSeeder } from '../src/legal/legal-seed.js';
import { signedUp, staffSession, withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 9a uçtan uca: yasal metinler (ADR-0066). Tohum metinler, herkese açık dizin ve metin, dil
 * yedeği, kayıttaki rızanın metne bağlanması, yönetimden yayım, yeniden onay ve yayın engeli.
 */
const TR = 'tr.localhost';
const BG = 'bg.localhost';
const SHOES = stableId('category:fashion.shoes.women.sneakers');
const BODY = 'Güncellenen sözleşme metni; avukat onayı bekleyen şablon. '.repeat(2);

let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (session: Session) => ({ Authorization: `Bearer ${session.accessToken}`, Host: TR });
const staff = (token: string) => ({ Authorization: `Bearer ${token}` });
const uuid = (publicId: string) => publicId.replace(/^[a-z]{2}_/, '');
const db = () => h.databases.db('TR');

beforeAll(async () => {
  h = await createHarness();
  await h.app.get(CatalogSeeder).seed('TR');
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
  await h.app.get(LegalSeeder).seed('TR');
  await h.app.get(LegalSeeder).seed('BG');
});

describe('yasal metinler', () => {
  it('tohum metinler herkese açık; eksik dilde varsayılan dil, sürüm geçmişi', async () => {
    const list = await http().get('/v1/legal').set('Host', TR).query({ lang: 'en' }).expect(200);
    expect(list.body.items.map((item: { slug: string }) => item.slug)).toEqual([
      'terms',
      'privacy',
      'marketing-consent',
      'cookies',
      'distance-sales',
      'prohibited-items',
    ]);
    expect(list.body.items[0]).toMatchObject({
      title: 'Terms of Use',
      version: '2026-12-07',
      fallback: false,
    });

    // TR marketinde Bulgarca metin yok: Türkçe gösterilir.
    const terms = await http().get('/v1/legal/terms').set('Host', TR).query({ lang: 'bg' });
    expect(terms.status).toBe(200);
    expect(terms.body).toMatchObject({
      title: 'Kullanıcı Sözleşmesi',
      locale: 'tr',
      fallback: true,
      current: true,
    });
    expect(terms.body.body).toContain('Argus Elektronik Ticaret A.Ş.');
    expect(terms.body.versions).toHaveLength(1);

    const bg = await http().get('/v1/legal/privacy').set('Host', BG).expect(200);
    expect(bg.body).toMatchObject({ title: 'Политика за поверителност', locale: 'bg' });
    await http().get('/v1/legal/unknown').set('Host', TR).expect(404);
  });

  it('kayıt rızası tohum sürümün metnine bağlanır', async () => {
    const user = await signedUp(h, TR, 'uye@example.com');
    const consents = await db().consent.findMany({
      where: { userId: uuid(user.user.id) },
      include: { document: true },
    });
    const terms = consents.find((c) => c.document.type === 'TERMS');
    expect(terms?.document).toMatchObject({ version: '2026-12-07', title: 'Kullanıcı Sözleşmesi' });
  });

  it('yönetici yeniden onaylı sürüm yayımlar; kullanıcı kabul edene kadar yayın yapamaz', async () => {
    const seller = await withPhone(h, TR, 'satici@example.com', '+905321234567');
    const listing = await db().listing.create({
      data: {
        id: randomUUID(),
        sellerId: uuid(seller.user.id),
        categoryId: SHOES,
        status: 'DRAFT',
        title: 'Az kullanılmış spor ayakkabı',
        description: 'Bir kez giyildi, kutusuyla birlikte gönderilir.',
        originalLocale: 'tr',
        priceMinor: 100_000n,
        currency: 'TRY',
      },
    });
    const admin = staff(await staffSession(h, 'admin@example.com', ['ADMIN'], ['TR']));
    const moderator = staff(await staffSession(h, 'mod@example.com', ['MODERATOR'], ['TR']));

    const view = await http().get('/v1/admin/tr/legal').set(admin).expect(200);
    expect(view.body.types[0]).toMatchObject({
      type: 'TERMS',
      current: { version: '2026-12-07' },
      titles: { tr: 'Kullanıcı Sözleşmesi', en: 'Terms of Use' },
    });
    await http().get('/v1/admin/tr/legal').set(moderator).expect(403);

    const invalid = await http()
      .post('/v1/admin/tr/legal')
      .set(admin)
      .send({ type: 'TERMS', requiresReconsent: true, texts: [] })
      .expect(400);
    expect(invalid.body.fields).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'texts' })]),
    );

    const published = await http()
      .post('/v1/admin/tr/legal')
      .set(admin)
      .send({
        type: 'TERMS',
        requiresReconsent: true,
        texts: [
          { locale: 'tr', title: 'Kullanıcı Sözleşmesi', body: BODY, changeSummary: 'Ücretler' },
        ],
      })
      .expect(201);
    expect(published.body.current.requiresReconsent).toBe(true);
    const version = published.body.published as string;
    expect(await db().auditLog.findFirst({ where: { action: 'legal.published' } })).toMatchObject({
      metadata: { type: 'TERMS', version, locales: ['tr'] },
    });

    const me = await http().get('/v1/me').set(bearer(seller)).expect(200);
    expect(me.body.pendingConsents).toEqual(['TERMS']);
    const denied = await http()
      .post(`/v1/me/listings/${listing.id}/publish`)
      .set(bearer(seller))
      .expect(403);
    expect(denied.body.code).toBe('legal.errors.reconsentRequired');

    // İngilizce sürüm artık yok: güncel metin Türkçe gösterilir; eski sürüm okunabilir.
    const current = await http().get('/v1/legal/terms').set('Host', TR).query({ lang: 'en' });
    expect(current.body).toMatchObject({ version, fallback: true, changeSummary: 'Ücretler' });
    const old = await http()
      .get('/v1/legal/terms')
      .set('Host', TR)
      .query({ lang: 'en', version: '2026-12-07' })
      .expect(200);
    expect(old.body).toMatchObject({ title: 'Terms of Use', current: false });

    const accepted = await http()
      .post('/v1/me/legal/accept')
      .set(bearer(seller))
      .send({ types: ['TERMS'] })
      .expect(200);
    expect(accepted.body).toEqual({ pending: [] });
    const after = await http().post(`/v1/me/listings/${listing.id}/publish`).set(bearer(seller));
    expect(after.body.code).not.toBe('legal.errors.reconsentRequired');
    const consents = await http().get('/v1/me/consents').set(bearer(seller)).expect(200);
    expect(consents.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'TERMS', version, currentVersion: version }),
      ]),
    );

    // Yeni kayıt güncel sürümü kabul eder; beklemez.
    const fresh = await signedUp(h, TR, 'yeni@example.com');
    const freshMe = await http().get('/v1/me').set(bearer(fresh)).expect(200);
    expect(freshMe.body.pendingConsents).toEqual([]);
  });
});
