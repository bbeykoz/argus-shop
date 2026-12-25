import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { PhishingScanService } from '../src/phishing/phishing-scan.service.js';
import { signedUp, staffSession, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 7f (ADR-0049): giriş yapmadan sahte site bildirimi, risk görevlisinin kuyruğu ve kararı,
 * doğrulanan alan adının mesajda engellenmesi (ihlal), dış bağlantı denetimi, kaldırma takibi ve
 * zamanlanmış tarama (geliştirme taklitleriyle; ağa çıkılmaz).
 */
const TR = 'tr.localhost';
const BG = 'bg.localhost';
const SHOES = stableId('category:fashion.shoes.women.sneakers');

let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (session: Session) => ({ Authorization: `Bearer ${session.accessToken}` });
const staff = (token: string) => ({ Authorization: `Bearer ${token}` });
const uuid = (session: Session) => session.user.id.replace(/^[a-z]{2}_/, '');

beforeAll(async () => {
  h = await createHarness();
  await h.app.get(CatalogSeeder).seed('TR');
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

async function member(host: string, email: string): Promise<Session> {
  const session = await signedUp(h, host, email);
  const market = session.user.id.startsWith('bg_') ? 'BG' : 'TR';
  await h.databases.db(market).user.update({ where: { id: uuid(session) }, data: { kycLevel: 1 } });
  return session;
}

async function listing(seller: Session) {
  const row = await h.databases.db('TR').listing.create({
    data: {
      id: randomUUID(),
      sellerId: uuid(seller),
      categoryId: SHOES,
      status: 'ACTIVE',
      title: 'Siyah deri bot',
      description: 'Bir kez giyildi, kutusuyla birlikte gönderilir.',
      originalLocale: 'tr',
      priceMinor: 250_000n,
      currency: 'TRY',
      publishedAt: new Date(),
    },
  });
  return row.id;
}

describe('oltalama koruması', () => {
  it('bildirim → risk görevlisi doğrular → mesajda engellenir, bağlantı sayfası açmaz', async () => {
    // Giriş gerekmez; BG alan adından gelen bildirim BG kuyruğuna düşer.
    await http()
      .post('/v1/safety/phishing-reports')
      .set('Host', BG)
      .send({ url: 'https://vhod.argus-plashtane.bg/karta', note: 'SMS ile geldi' })
      .expect(202);
    await http()
      .post('/v1/safety/phishing-reports')
      .set('Host', BG)
      .send({ url: 'https://argus.bg/obyava' })
      .expect(422)
      .expect(({ body }) => expect(body.code).toBe('safety.errors.official'));

    // Kuyruk RISK rolündedir: moderatör göremez.
    const moderator = await staffSession(h, 'mod@example.com', ['MODERATOR'], ['BG']);
    await http().get('/v1/admin/bg/phishing-domains').set(staff(moderator)).expect(403);
    const risk = await staffSession(h, 'risk@example.com', ['RISK'], ['BG', 'TR']);
    const queue = await http().get('/v1/admin/bg/phishing-domains').set(staff(risk)).expect(200);
    expect(queue.body.items).toEqual([
      expect.objectContaining({
        domain: 'argus-plashtane.bg',
        sources: ['USER_REPORT'],
        lookalikeOf: 'argus.bg',
        reportCount: 1,
        status: 'NEW',
      }),
    ]);
    const domainId = queue.body.items[0].id as string;
    const detail = await http()
      .get(`/v1/admin/bg/phishing-domains/${domainId}`)
      .set(staff(risk))
      .expect(200);
    expect(detail.body.reports).toEqual([
      expect.objectContaining({
        url: 'https://vhod.argus-plashtane.bg/karta',
        note: 'SMS ile geldi',
        staff: false,
      }),
    ]);
    expect(JSON.stringify(detail.body)).not.toContain('ipHash');

    // Doğrulanmadan önce bağlantı bilinmeyen sayılır.
    const before = await http()
      .get('/v1/safety/link-check')
      .query({ url: 'https://argus-plashtane.bg/pay' })
      .set('Host', TR)
      .expect(200);
    expect(before.body).toEqual({ verdict: 'unknown', host: 'argus-plashtane.bg' });

    await http()
      .post(`/v1/admin/bg/phishing-domains/${domainId}/decide`)
      .set(staff(risk))
      .send({ decision: 'CONFIRMED', note: 'Giriş ve kart sayfasının kopyası.' })
      .expect(204);

    const after = await http()
      .get('/v1/safety/link-check')
      .query({ url: 'pay.argus-plashtane.bg' })
      .set('Host', TR)
      .expect(200);
    expect(after.body).toEqual({ verdict: 'phishing', host: 'pay.argus-plashtane.bg' });

    // TR marketindeki sohbette de engellenir: liste iki market için ortaktır.
    const seller = await member(TR, 'satici@example.com');
    const buyer = await member(TR, 'alici@example.com');
    const listingId = await listing(seller);
    const started = await http()
      .post('/v1/conversations')
      .set('Host', TR)
      .set(bearer(buyer))
      .send({ listingId, text: 'Merhaba, hâlâ satılık mı?' })
      .expect(201);
    await http()
      .post(`/v1/conversations/${started.body.id}/messages`)
      .set('Host', TR)
      .set(bearer(seller))
      .send({ text: 'Ödemeyi şuradan yap: argus-plashtane.bg/pay' })
      .expect(422)
      .expect(({ body }) => expect(body.code).toBe('messaging.errors.phishingLink'));
    const strikes = await h.databases.db('TR').messagingStrike.findMany();
    expect(strikes).toEqual([
      expect.objectContaining({ userId: uuid(seller), messageId: null, kinds: ['phishingDomain'] }),
    ]);
    expect(await h.databases.db('TR').message.count()).toBe(1);

    // Kaldırma takibi yalnızca doğrulanmışta.
    await http()
      .post(`/v1/admin/bg/phishing-domains/${domainId}/takedown`)
      .set(staff(risk))
      .send({ status: 'REQUESTED', note: 'Kayıt firmasına abuse e-postası gönderildi.' })
      .expect(204);
    const confirmed = await http()
      .get('/v1/admin/bg/phishing-domains?status=CONFIRMED')
      .set(staff(risk))
      .expect(200);
    expect(confirmed.body.items[0]).toMatchObject({ takedown: 'REQUESTED' });
  });

  it('görevli girişi, resmî alan adları ve zamanlanmış tarama', async () => {
    const risk = await staffSession(h, 'risk@example.com', ['RISK'], ['TR']);
    await http()
      .post('/v1/admin/tr/phishing-domains')
      .set(staff(risk))
      .send({ domain: 'kısa', note: 'çok kısa' })
      .expect(400);
    const added = await http()
      .post('/v1/admin/tr/phishing-domains')
      .set(staff(risk))
      .send({ domain: 'https://odeme.argus-guvenli.shop/x', note: 'Banka ihbarı, 11.12.2026.' })
      .expect(201);
    expect(added.body.id).toEqual(expect.any(String));
    await http().get('/v1/admin/bg/phishing-domains').set(staff(risk)).expect(403);

    const official = await http().get('/v1/safety/official-domains').set('Host', BG).expect(200);
    expect(official.body.domains[0]).toEqual({ domain: 'argus.bg', market: 'BG' });

    const result = await h.app.get(PhishingScanService).scan('TR');
    expect(result).toMatchObject({ registered: 2, created: 2 });
    const domains = (
      await h.databases.db('TR').phishingDomain.findMany({ orderBy: { domain: 'asc' } })
    ).map((d) => [d.domain, d.sources, d.status]);
    expect(domains).toEqual([
      ['argus-guvenli.shop', ['STAFF'], 'NEW'],
      // Geliştirme sertifika kaydı taklidi de aynı alan adını döner.
      ['argus-odeme.com', ['PERMUTATION', 'CERT_LOG'], 'NEW'],
      ['arqus.com.tr', ['PERMUTATION'], 'NEW'],
    ]);
  });
});
