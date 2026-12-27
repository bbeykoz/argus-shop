import { applyMarketOverrides } from '@argus/config';
import request from 'supertest';
import { NewsletterContentService } from '../src/newsletter/newsletter-content.service.js';
import { NewsletterService } from '../src/newsletter/newsletter.service.js';
import { signedUp, staffSession } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/** Haftalık bülten (rakip 3a, ADR-0122): alıcı seçimi, tek gönderim ve çıkış gerçek veritabanında. */
const TR = 'tr.localhost';
const THURSDAY = new Date('2026-12-24T07:30:00Z');
let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (token: string) => ({ Authorization: `Bearer ${token}`, Host: TR });
const db = () => h.databases.db('TR');
const uuid = (publicId: string) => publicId.replace(/^[a-z]{2}_/, '');

const product = (n: number) => ({
  id: `0190c2f0-0000-7000-8000-00000000000${n}`,
  slug: `urun-${n}`,
  title: `Ürün ${n}`,
  price: { amountMinor: 1_000, currency: 'TRY' as const },
  previousPrice: { amountMinor: 2_000, currency: 'TRY' as const },
  cover: null,
  store: 'Mağaza',
});

beforeAll(async () => {
  h = await createHarness();
  // İçerik aramadan gelir (kendi testi var); burada alıcılar ve gönderim denenir.
  vi.spyOn(h.app.get(NewsletterContentService), 'load').mockResolvedValue({
    drops: [1, 2, 3, 4].map(product),
    popular: [],
    coupons: [],
  });
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
  applyMarketOverrides('TR', { newsletter: { enabled: true } });
});
afterEach(() => {
  applyMarketOverrides('TR', {});
});

const consent = (token: string, granted: boolean) =>
  http().put('/v1/me/consents/marketing').set(bearer(token)).send({ granted });

it('yalnızca son kararı "izin var" olana, haftada bir; çıkan bir daha almaz', async () => {
  const [yes, , changed, suspended] = [
    await signedUp(h, TR, 'izinli@example.com'),
    await signedUp(h, TR, 'izinsiz@example.com'),
    await signedUp(h, TR, 'vazgecen@example.com'),
    await signedUp(h, TR, 'askida@example.com'),
  ];
  for (const session of [yes, changed, suspended]) {
    expect((await consent(session!.accessToken, true)).status).toBeLessThan(300);
  }
  expect((await consent(changed!.accessToken, false)).status).toBeLessThan(300);
  await db().user.update({
    where: { id: uuid(suspended!.user.id) },
    data: { status: 'SUSPENDED' },
  });
  h.mail.sent.length = 0;

  const service = h.app.get(NewsletterService);
  expect(await service.run('TR', THURSDAY)).toBe(1);
  expect(h.mail.sent.map((mail) => mail.to)).toEqual(['izinli@example.com']);
  const [mail] = h.mail.sent;
  expect(mail!.headers).toMatchObject({ 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
  expect(await db().newsletterIssue.findMany()).toMatchObject([
    { week: '2026-W52', status: 'SENT', itemCount: 4, sentCount: 1 },
  ]);
  // Aynı hafta yeniden çalışınca kimseye gitmez.
  expect(await service.run('TR', THURSDAY)).toBe(0);

  const token = h.mail.lastToken('izinli@example.com');
  const leave = (value: string) =>
    http().post('/v1/newsletter/unsubscribe').set('Host', TR).send({ token: value });
  await leave(`${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`).expect(400);
  await leave(token).expect(204);
  await leave(token).expect(204);
  const decisions = await db().consent.findMany({
    where: { userId: uuid(yes!.user.id), document: { type: 'MARKETING_CONSENT' } },
    orderBy: { createdAt: 'asc' },
  });
  expect(decisions.map((row) => row.granted).slice(-2)).toEqual([true, false]);

  const nextWeek = new Date(THURSDAY.getTime() + 7 * 86_400_000);
  expect(await service.run('TR', nextWeek)).toBe(0);
});

it('panel: özet, önizleme ve deneme yalnızca yöneticiye', async () => {
  const admin = await staffSession(h, 'yonetici@example.com', ['ADMIN'], ['TR']);
  const finance = await staffSession(h, 'finans@example.com', ['FINANCE'], ['TR']);
  const get = (path: string, token: string) =>
    http().get(`/v1/admin/tr/newsletter${path}`).set(bearer(token));
  await get('', finance).expect(403);
  expect((await get('', admin).expect(200)).body).toMatchObject({
    enabled: true,
    recipients: 0,
    issues: [],
  });
  const preview = await get('/preview?locale=en', admin).expect(200);
  expect(preview.body).toMatchObject({ items: 4 });
  expect(preview.body.html).toContain('lang="en"');

  h.mail.sent.length = 0;
  await http()
    .post('/v1/admin/tr/newsletter/test')
    .set(bearer(admin))
    .send({ locale: 'tr' })
    .expect(202);
  expect(h.mail.sent.map((mail) => mail.to)).toEqual(['yonetici@example.com']);
  expect(await db().auditLog.count({ where: { action: 'newsletter.tested' } })).toBe(1);
});
