import { randomUUID } from 'node:crypto';
import { decodeId } from '@argus/types';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { ModerationRulesService } from '../src/moderation/moderation-rules.service.js';
import { PrivacyJobs } from '../src/privacy/privacy-jobs.service.js';
import { signedUp, staffSession, withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';
import { TEST_RULES } from './moderation-helpers.js';

/**
 * Giydirme e3 (ADR-0108): ilanda herkese açık soru ve cevap. Hak, tarama, sınırlar, engel ve
 * yaptırım, bildirim, şikâyet ve moderasyon, hesap silme (gerçek veritabanı).
 */
const TR = 'tr.localhost';
const BG = 'bg.localhost';

let h: Harness;
let seller: Session;
let buyer: Session;
let listingId: string;
const db = () => h.databases.db('TR');
const uuid = (session: Session) => decodeId(session.user.id)!.uuid;
const http = () => request(h.app.getHttpServer());
const post = (session: Session | string, path: string, body: object, host = TR) =>
  http()
    .post(path)
    .set({
      Authorization: `Bearer ${typeof session === 'string' ? session : session.accessToken}`,
      Host: host,
    })
    .send(body);
const list = async (id = listingId) =>
  (await http().get(`/v1/listings/${id}/questions`).set('Host', TR).expect(200)).body as {
    enabled: boolean;
    count: number;
    items: {
      id: string;
      text: string;
      author: string | null;
      answer: string | null;
    }[];
    nextCursor: string | null;
  };
const ask = (session: Session, text: string, id = listingId, host = TR) =>
  post(session, `/v1/listings/${id}/questions`, { text }, host);
const notifications = (session: Session, type: string) =>
  db().notification.count({ where: { userId: uuid(session), type } });

async function listing(sellerId: string, status: 'ACTIVE' | 'SOLD' | 'DRAFT' = 'ACTIVE') {
  const row = await db().listing.create({
    data: {
      sellerId,
      categoryId: stableId('category:fashion.shoes.women.sneakers'),
      title: 'Siyah deri bot',
      description: 'Açıklama metni en az birkaç kelime içerir.',
      originalLocale: 'tr',
      currency: 'TRY',
      priceMinor: 25_000n,
      status,
      delivery: ['SHIPPING'],
      publishedAt: new Date(),
      expiresAt: new Date(Date.now() + 86_400_000),
      attributes: {},
    },
  });
  return row.id;
}

/** Dakikalık sınır testin konusu değilse önceki sorular geriye alınır. */
const calmDown = () =>
  db().listingQuestion.updateMany({ data: { createdAt: new Date(Date.now() - 5 * 60_000) } });

beforeAll(async () => {
  h = await createHarness();
  await h.app.get(CatalogSeeder).seed('TR');
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
  await h.app.get(ModerationRulesService).seed('TR', TEST_RULES);
  seller = await withPhone(h, TR, 'satici@example.com', '+905321234567');
  buyer = await withPhone(h, TR, 'alici@example.com', '+905321234568');
  listingId = await listing(uuid(seller));
});

describe('Soru-Cevap', () => {
  it('soru ve cevap herkese açık; ad kısaltılır; yalnızca satıcı bir kez cevaplar', async () => {
    expect(await list()).toEqual({ enabled: true, count: 0, items: [], nextCursor: null });
    const asked = await ask(buyer, '  Kutusu   duruyor mu? ').expect(201);
    expect(asked.body).toMatchObject({ locale: 'tr', author: 'T*** K***', answer: null });
    expect(await notifications(seller, 'questionReceived')).toBe(1);

    const path = `/v1/questions/${asked.body.id}/answer`;
    await post(buyer, path, { text: 'Kendime cevap' }).expect(404);
    const answered = await post(seller, path, { text: 'Evet, faturasıyla birlikte.' }).expect(200);
    expect(answered.body.answer).toBe('Evet, faturasıyla birlikte.');
    await post(seller, path, { text: 'İkinci cevap' }).expect(409);
    expect(await notifications(buyer, 'questionAnswered')).toBe(1);

    const page = await list();
    expect(page).toMatchObject({ count: 1, nextCursor: null });
    expect(page.items[0]).toMatchObject({
      author: 'T*** K***',
      answer: 'Evet, faturasıyla birlikte.',
    });
    // Kimlik sızmaz.
    expect(JSON.stringify(page)).not.toContain(uuid(buyer));

    // Bildirim ilanın Soru-Cevap sekmesine gider.
    await h.deliverNotifications();
    const mail = h.mail.sent.filter((m) => m.to === 'alici@example.com').at(-1)!;
    expect(mail.subject).toBe('Satıcı sorunuzu cevapladı');
    expect(mail.text).toContain(`siyah-deri-bot-${listingId}#tab-questions`);
  });

  it('iletişim bilgisi, dış bağlantı, engelleyen ve şüpheli ifade yayınlanmaz', async () => {
    for (const text of [
      'Beni 0532 123 45 67 numarasından arayın',
      'TR33 0006 1005 1978 6457 8413 26 hesabına yatırsam olur mu',
      'Şuradan bakar mısınız: https://ornek-odeme.com/öde',
    ]) {
      const refused = await ask(buyer, text).expect(400);
      expect(refused.body.fields).toEqual([{ field: 'text', code: 'contact_info' }]);
    }
    for (const text of ['kokain var mı', 'Oyuncak tabanca da var mı']) {
      const refused = await ask(buyer, text).expect(400);
      expect(refused.body.fields).toEqual([{ field: 'text', code: 'prohibited' }]);
    }
    await ask(buyer, '   ').expect(400);
    await ask(buyer, 'a'.repeat(301)).expect(400);
    expect((await list()).count).toBe(0);

    const { body } = await ask(buyer, 'Numarası tam mı?').expect(201);
    const refused = await post(seller, `/v1/questions/${body.id}/answer`, {
      text: 'WhatsApp: 0532 123 45 67',
    }).expect(400);
    expect(refused.body.fields).toEqual([{ field: 'text', code: 'contact_info' }]);
    expect((await list()).items[0]!.answer).toBeNull();
  });

  it('kendi ilanı, yayında olmayan ilan, doğrulanmamış telefon ve başka market soramaz', async () => {
    await ask(seller, 'Kendi ilanıma soru').expect(400);
    const sold = await listing(uuid(seller), 'SOLD');
    await ask(buyer, 'Hâlâ satılık mı?', sold).expect(409);
    expect((await list(sold)).count).toBe(0);
    const draft = await listing(uuid(seller), 'DRAFT');
    await http().get(`/v1/listings/${draft}/questions`).set('Host', TR).expect(404);
    await ask(buyer, 'Taslak mı?', draft).expect(404);
    await ask(buyer, 'Yok', randomUUID()).expect(404);
    await ask(buyer, 'Yok', 'bozuk').expect(404);
    const plain = await signedUp(h, TR, 'telefonsuz@example.com');
    await ask(plain, 'Kargo dahil mi?').expect(403);
    const bulgarian = await withPhone(h, BG, 'sofia@example.com', '+359888123456');
    await ask(bulgarian, 'Има ли кутия?', listingId, BG).expect(404);
    await http().post(`/v1/listings/${listingId}/questions`).send({ text: 'Kim?' }).expect(401);
  });

  it('engellenen ve yaptırımlı hesap soramaz', async () => {
    await post(seller, '/v1/blocks', { userId: buyer.user.id }).expect(204);
    await ask(buyer, 'Ölçüsü nedir?').expect(403);
    await db().userBlock.deleteMany();
    await db().user.update({
      where: { id: uuid(buyer) },
      data: { status: 'RESTRICTED', restrictedUntil: new Date(Date.now() + 86_400_000) },
    });
    await ask(buyer, 'Ölçüsü nedir?').expect(403);
  });

  it('aynı anda gelen sorular sınırı birlikte geçemez', async () => {
    const statuses = await Promise.all(
      Array.from({ length: 6 }, async (_, n) => (await ask(buyer, `Eşzamanlı ${n}`)).status),
    );
    expect(statuses.filter((status) => status === 201)).toHaveLength(3);
    expect((await list()).count).toBe(3);
  });

  it('dakikada ve ilan başına soru sınırı; sayfalama', async () => {
    const other = await listing(uuid(seller));
    for (const n of [1, 2, 3]) await ask(buyer, `Soru ${n}`).expect(201);
    await ask(buyer, 'Dördüncü', other).expect(429);
    await calmDown();
    // Bu ilanda üç soru cevap bekliyor.
    await ask(buyer, 'Dördüncü').expect(409);
    await ask(buyer, 'Dördüncü', other).expect(201);

    await db().listingQuestion.createMany({
      data: Array.from({ length: 20 }, (_, n) => ({
        listingId,
        askerId: uuid(buyer),
        text: `Eski soru ${n}`,
        locale: 'tr' as const,
        createdAt: new Date(Date.now() - (n + 10) * 60_000),
      })),
    });
    const first = await list();
    expect(first.count).toBe(23);
    expect(first.items).toHaveLength(20);
    const next = await http()
      .get(`/v1/listings/${listingId}/questions?cursor=${first.nextCursor}`)
      .set('Host', TR)
      .expect(200);
    expect(next.body.items).toHaveLength(3);
    expect(next.body.nextCursor).toBeNull();
  });

  it('şikâyet, moderatör kararı, gerekçe bildirimi ve denetim kaydı', async () => {
    const reader = await withPhone(h, TR, 'okur@example.com', '+905321234569');
    const mod = await staffSession(h, 'moderator@example.com', ['MODERATOR'], ['TR']);
    const { body: question } = await ask(buyer, 'Bu ne biçim ilan?').expect(201);
    const report = (session: Session, body: object) =>
      post(session, `/v1/questions/${question.id}/report`, body);
    // Soran kendi cevapsız sorusunu şikâyet edemez.
    await report(buyer, { reason: 'OFFENSIVE' }).expect(400);
    await report(reader, { reason: 'OTHER' }).expect(400);
    await report(seller, { reason: 'OFFENSIVE', note: 'Hakaret' }).expect(204);
    await report(seller, { reason: 'OFFENSIVE' }).expect(409);

    const queue = () =>
      http()
        .get('/v1/admin/tr/questions')
        .set({ Authorization: `Bearer ${mod}`, Host: TR });
    const decide = (body: object) =>
      post(mod, `/v1/admin/tr/questions/${question.id}/decide`, body);
    await http()
      .get('/v1/admin/tr/questions')
      .set({ Authorization: `Bearer ${reader.accessToken}`, Host: TR })
      .expect(403);
    expect((await queue().expect(200)).body.items).toEqual([
      expect.objectContaining({
        id: question.id,
        listingTitle: 'Siyah deri bot',
        asker: { id: buyer.user.id, name: 'Test Kullanıcı' },
        reports: [expect.objectContaining({ reason: 'OFFENSIVE', note: 'Hakaret' })],
      }),
    ]);

    // Yayında kalır: şikâyet reddedilir, kuyruk boşalır.
    await decide({ decision: 'PUBLISH' }).expect(200);
    expect((await queue()).body.items).toEqual([]);
    await decide({ decision: 'PUBLISH' }).expect(409);
    await decide({ decision: 'REMOVE_ANSWER' }).expect(409);

    // Cevabın kaldırılması: satıcı yeniden cevaplayabilir.
    const answerPath = `/v1/questions/${question.id}/answer`;
    await post(seller, answerPath, { text: 'Beğenmeyen almasın.' }).expect(200);
    await report(buyer, { reason: 'OFFENSIVE' }).expect(204);
    await decide({ decision: 'REMOVE_ANSWER' }).expect(400);
    await decide({ decision: 'REMOVE_ANSWER', note: 'Alıcıya karşı kaba bir dil.' }).expect(200);
    expect((await list()).items[0]!.answer).toBeNull();
    expect(await notifications(seller, 'questionAnswerRemoved')).toBe(1);
    await post(seller, answerPath, { text: 'Ayrıntılar açıklamada.' }).expect(200);

    // Karara bağlanmış şikâyet yeni cevap için yeniden açılır.
    await report(buyer, { reason: 'OTHER', note: 'Yine aynı dil' }).expect(204);
    await report(buyer, { reason: 'OFFENSIVE' }).expect(409);
    expect((await queue()).body.items[0].reports).toEqual([
      expect.objectContaining({ reason: 'OTHER', note: 'Yine aynı dil' }),
    ]);

    // Gizleme gerekçesiz olmaz; gerekçe sorana, cevap varsa satıcıya da gider.
    await decide({ decision: 'HIDE', note: 'Kısa' }).expect(400);
    await decide({ decision: 'HIDE', note: 'Satıcıya yönelik hakaret içeriyor.' }).expect(200);
    expect((await list()).count).toBe(0);
    expect(await notifications(buyer, 'questionHidden')).toBe(1);
    expect(await notifications(seller, 'questionAnswerRemoved')).toBe(2);
    // Eski ekrandaki ikinci moderatör gizlenen soruyu geri açamaz.
    await decide({ decision: 'PUBLISH' }).expect(409);
    await h.deliverNotifications();
    const mail = h.mail.sent.filter((m) => m.to === 'alici@example.com').at(-1)!;
    expect(mail.subject).toBe('Sorunuz gizlendi');
    expect(mail.text).toContain('Satıcıya yönelik hakaret içeriyor.');
    await report(reader, { reason: 'OFFENSIVE' }).expect(404);
    expect(await db().auditLog.count({ where: { action: 'question.moderated' } })).toBe(3);
  });

  it('hesap silinince cevapsız soru gider, cevaplı soru kimliksiz kalır', async () => {
    const { body: answered } = await ask(buyer, 'Kutusu var mı?').expect(201);
    await ask(buyer, 'Kargo ne zaman çıkar?').expect(201);
    await post(seller, `/v1/questions/${answered.id}/answer`, { text: 'Var.' }).expect(200);
    await db().user.update({
      where: { id: uuid(buyer) },
      data: { status: 'PENDING_DELETION' },
    });
    await h.app.get(PrivacyJobs).anonymize('TR', uuid(buyer));
    const page = await list();
    expect(page.count).toBe(1);
    expect(page.items[0]).toMatchObject({ text: 'Kutusu var mı?', author: null, answer: 'Var.' });
    expect(await db().listingQuestion.count({ where: { askerId: uuid(buyer) } })).toBe(0);
  });
});
