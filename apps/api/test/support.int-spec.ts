import { decodeId } from '@argus/types';
import request from 'supertest';
import { SupportDeskService } from '../src/support/support-desk.service.js';
import { signedUp, staffSession, withPhone } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 8j uçtan uca: destek talepleri (ADR-0062). Talep ve ekler, görevli kuyruğu, üstlenme,
 * yanıt ve iç not, kapanış, memnuniyet puanı, otomatik kapanma, bildirimler ve canlı destek
 * durumu (gerçek veritabanı).
 */
const TR = 'tr.localhost';
const DAY_MS = 86_400_000;
// 1×1 PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const PDF = Buffer.from('%PDF-1.7\n1 0 obj << >> endobj\n%%EOF\n');

let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (token: string) => ({ Authorization: `Bearer ${token}`, Host: TR });
const db = () => h.databases.db('TR');

beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

async function upload(token: string, body: Buffer, contentType: string): Promise<string> {
  const res = await http()
    .post('/v1/support/uploads')
    .set(bearer(token))
    .send({ contentType, size: body.length })
    .expect(200);
  const key = res.body.key as string;
  h.storage.upload(key, body, contentType);
  return key;
}

const notifications = (userId: string, type: string) =>
  db().notification.count({ where: { userId, type } });

describe('Destek talepleri', () => {
  it('kullanıcı açar; görevli üstlenir, iç not düşer, yanıtlar; kullanıcı kapatır ve puanlar', async () => {
    const user = await withPhone(h, TR, 'kullanici@example.com', '+905321234567');
    const userId = decodeId(user.user.id)!.uuid;
    const agent = await staffSession(h, 'destek@example.com', ['SUPPORT'], ['TR']);

    const image = await upload(user.accessToken, PNG, 'image/png');
    const pdf = await upload(user.accessToken, PDF, 'application/pdf');
    const created = await http()
      .post('/v1/support/tickets')
      .set(bearer(user.accessToken))
      .send({
        category: 'PAYMENT',
        subject: 'Para çekme talebim bekliyor',
        body: 'Üç gündür para çekme talebim işlenmedi.',
        uploadKeys: [image, pdf],
      })
      .expect(201);
    const id = created.body.id as string;
    expect(created.body).toMatchObject({
      status: 'OPEN',
      category: 'PAYMENT',
      locale: 'tr',
      canReply: true,
      messages: [
        {
          author: 'USER',
          attachments: [{ contentType: 'image/webp' }, { contentType: 'application/pdf' }],
        },
      ],
    });
    expect(created.body.reference).toMatch(/^D-\d{6}$/);
    const files = await db().supportAttachment.findMany({ orderBy: { createdAt: 'asc' } });
    expect(files.map((f) => f.key)).toEqual([
      expect.stringMatching(new RegExp(`^support/tr/${userId}/[0-9a-f-]{36}\\.webp$`)),
      expect.stringMatching(new RegExp(`^support/tr/${userId}/[0-9a-f-]{36}\\.pdf$`)),
    ]);
    expect(h.storage.objects.has(image)).toBe(false);

    // Sahte PDF reddedilir; başkasının yükleme anahtarı kabul edilmez.
    const fake = await upload(user.accessToken, Buffer.from('<html>'), 'application/pdf');
    await http()
      .post(`/v1/support/tickets/${id}/messages`)
      .set(bearer(user.accessToken))
      .send({ body: 'Ek', uploadKeys: [fake] })
      .expect(422);
    await http()
      .post(`/v1/support/tickets/${id}/messages`)
      .set(bearer(user.accessToken))
      .send({ body: 'Ek', uploadKeys: ['uploads/support/tr/baska/x'] })
      .expect(400);

    // Başka kullanıcı talebi göremez; kullanıcı masaya erişemez.
    const stranger = await signedUp(h, TR, 'yabanci@example.com');
    await http().get(`/v1/support/tickets/${id}`).set(bearer(stranger.accessToken)).expect(404);
    await http().get('/v1/admin/tr/support').set(bearer(user.accessToken)).expect(403);

    const queue = await http().get('/v1/admin/tr/support').set(bearer(agent)).expect(200);
    expect(queue.body.counts).toMatchObject({ unassigned: 1, overdue: 0, mine: 0 });
    expect(queue.body.items).toEqual([
      expect.objectContaining({ id, assignee: null, overdue: false, priority: 'NORMAL' }),
    ]);

    await http()
      .post(`/v1/admin/tr/support/${id}/claim`)
      .set(bearer(agent))
      .expect(200)
      .expect((res) => expect(res.body.assignee).toMatchObject({ mine: true }));
    await http()
      .post(`/v1/admin/tr/support/${id}/messages`)
      .set(bearer(agent))
      .send({ body: 'Finans ekibine aktarıldı.', internal: true })
      .expect(200);
    await http()
      .patch(`/v1/admin/tr/support/${id}`)
      .set(bearer(agent))
      .send({ priority: 'HIGH' })
      .expect(200);
    const replied = await http()
      .post(`/v1/admin/tr/support/${id}/messages`)
      .set(bearer(agent))
      .send({ body: 'Talebiniz bugün işlenecek.' })
      .expect(200);
    expect(replied.body).toMatchObject({
      status: 'PENDING_USER',
      priority: 'HIGH',
      respondBy: null,
    });
    expect(replied.body.messages.map((m: { internal: boolean }) => m.internal)).toEqual([
      false,
      true,
      false,
    ]);
    expect(await notifications(userId, 'supportReplied')).toBe(1);

    const seen = await http()
      .get(`/v1/support/tickets/${id}`)
      .set(bearer(user.accessToken))
      .expect(200);
    expect(seen.body.status).toBe('PENDING_USER');
    expect(seen.body.messages.map((m: { body: string }) => m.body)).toEqual([
      'Üç gündür para çekme talebim işlenmedi.',
      'Talebiniz bugün işlenecek.',
    ]);
    expect(seen.body.messages[1]).not.toHaveProperty('staff');
    expect(seen.body.autoCloseAt).toEqual(expect.any(String));

    const answered = await http()
      .post(`/v1/support/tickets/${id}/messages`)
      .set(bearer(user.accessToken))
      .send({ body: 'Teşekkürler, bekliyorum.' })
      .expect(200);
    expect(answered.body.status).toBe('OPEN');

    await http()
      .post(`/v1/support/tickets/${id}/close`)
      .set(bearer(user.accessToken))
      .expect(200)
      .expect((res) =>
        expect(res.body).toMatchObject({ status: 'CLOSED', closedBy: 'USER', canRate: true }),
      );
    await http()
      .post(`/v1/support/tickets/${id}/messages`)
      .set(bearer(user.accessToken))
      .send({ body: 'Bir şey daha' })
      .expect(409);
    await http()
      .post(`/v1/support/tickets/${id}/rating`)
      .set(bearer(user.accessToken))
      .send({ rating: 5, comment: 'Hızlı çözüldü' })
      .expect(200)
      .expect((res) => expect(res.body).toMatchObject({ rating: 5, canRate: false }));
    await http()
      .post(`/v1/support/tickets/${id}/rating`)
      .set(bearer(user.accessToken))
      .send({ rating: 1 })
      .expect(409);

    const audit = await db().auditLog.findMany({
      where: { action: { startsWith: 'support.ticket_' } },
      orderBy: { createdAt: 'asc' },
    });
    expect(audit.map((a) => a.action)).toEqual([
      'support.ticket_claimed',
      'support.ticket_updated',
    ]);

    const closed = await http()
      .get('/v1/support/tickets?view=closed')
      .set(bearer(user.accessToken))
      .expect(200);
    expect(closed.body.items).toEqual([expect.objectContaining({ id, status: 'CLOSED' })]);
  });

  it('görevli yanıtından sonra sessiz kalan talep otomatik kapanır; açık talep sınırı', async () => {
    const user = await withPhone(h, TR, 'kullanici@example.com', '+905321234567');
    const userId = decodeId(user.user.id)!.uuid;
    const agent = await staffSession(h, 'destek@example.com', ['SUPPORT'], ['TR']);
    const open = (subject: string) =>
      http()
        .post('/v1/support/tickets')
        .set(bearer(user.accessToken))
        .send({ category: 'TECHNICAL', subject, body: 'Sayfa açılmıyor.' });

    const first = (await open('Uygulama açılmıyor').expect(201)).body.id as string;
    for (let i = 0; i < 4; i += 1) await open(`Başka sorun ${i}`).expect(201);
    await open('Altıncı talep')
      .expect(409)
      .expect((res) => expect(res.body.code).toBe('support.errors.tooManyOpen'));

    // Sahipsiz talebi yanıtlayan görevli üstlenir.
    await http()
      .post(`/v1/admin/tr/support/${first}/messages`)
      .set(bearer(agent))
      .send({ body: 'Uygulamayı güncelleyip yeniden dener misiniz?' })
      .expect(200)
      .expect((res) => expect(res.body.assignee).toMatchObject({ mine: true }));

    const desk = h.app.get(SupportDeskService);
    expect(await desk.autoClose('TR', new Date(Date.now() + 6 * DAY_MS))).toBe(0);
    expect(await desk.autoClose('TR', new Date(Date.now() + 8 * DAY_MS))).toBe(1);
    const ticket = await http()
      .get(`/v1/support/tickets/${first}`)
      .set(bearer(user.accessToken))
      .expect(200);
    expect(ticket.body).toMatchObject({ status: 'CLOSED', closedBy: 'AUTO', canRate: true });
    expect(ticket.body.messages.at(-1)).toMatchObject({ author: 'SYSTEM', body: 'closedAuto' });
    expect(await notifications(userId, 'supportClosed')).toBe(1);

    // Kapanınca yeni talep açılabilir.
    await open('Altıncı talep').expect(201);
  });

  it('canlı destek durumu giriş yapmış kullanıcıya döner', async () => {
    const user = await signedUp(h, TR, 'kullanici@example.com');
    const res = await http().get('/v1/support/live-chat').set(bearer(user.accessToken)).expect(200);
    expect(res.body.hours).toMatchObject({
      from: '09:00',
      to: '18:00',
      timeZone: 'Europe/Istanbul',
    });
    if (res.body.available) {
      expect(res.body.widget).toMatchObject({
        provider: 'dev',
        user: { userId: user.user.id, hash: expect.stringMatching(/^[0-9a-f]{64}$/) },
      });
    } else {
      expect(res.body).toMatchObject({ reason: 'outsideHours', widget: null });
    }
    await http().get('/v1/support/live-chat').set('Host', TR).expect(401);
  });
});
