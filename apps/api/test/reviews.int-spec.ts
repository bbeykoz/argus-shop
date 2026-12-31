import { randomUUID } from 'node:crypto';
import { decodeId, encodeId } from '@argus/types';
import sharp from 'sharp';
import request from 'supertest';
import type { Fulfillment, OrderStatus } from '../src/generated/prisma/client.js';
import { ModerationRulesService } from '../src/moderation/moderation-rules.service.js';
import { withPhone, staffSession } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';
import { TEST_RULES } from './moderation-helpers.js';

/**
 * Faz 8i uçtan uca: puan ve yorumlar (ADR-0061). Hak, tarama, düzenleme, satıcı yanıtı,
 * herkese açık liste ve istatistik, şikâyet ve moderasyon, bildirimler (gerçek veritabanı).
 */
const TR = 'tr.localhost';
const DAY_MS = 86_400_000;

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
  await h.app.get(ModerationRulesService).seed('TR', TEST_RULES);
});

interface Seed {
  readonly status?: OrderStatus;
  readonly fulfillment?: Fulfillment;
  readonly event?: string;
  readonly closedAt?: Date;
  readonly title?: string;
}

/** Ödenmiş ve kapanmış sipariş (varsayılan: kargolu, alıcı onayıyla tamamlandı). */
async function seedOrder(sellerId: string, buyerId: string, seed: Seed = {}): Promise<string> {
  const status = seed.status ?? 'COMPLETED';
  const closedAt = seed.closedAt ?? new Date();
  const order = await db().order.create({
    data: {
      listingId: randomUUID(),
      listingTitle: seed.title ?? 'Siyah deri bot',
      sellerId,
      buyerId,
      fulfillment: seed.fulfillment ?? 'SHIPPING',
      status,
      currency: 'TRY',
      itemMinor: 250_000n,
      buyerTotalMinor: 250_000n,
      sellerCommissionMinor: 12_500n,
      sellerNetMinor: 237_500n,
      paymentDeadline: new Date(closedAt.getTime() - 3 * DAY_MS),
      paidAt: new Date(closedAt.getTime() - 2 * DAY_MS),
      completedAt: status === 'COMPLETED' ? closedAt : null,
      cancelledAt: status === 'COMPLETED' ? null : closedAt,
    },
  });
  await db().orderEvent.create({
    data: {
      orderId: order.id,
      event: seed.event ?? 'approved',
      to: status,
      actor: 'BUYER',
    },
  });
  return encodeId('TR', order.id);
}

async function users() {
  const seller = await withPhone(h, TR, 'satici@example.com', '+905321234567');
  const buyer = await withPhone(h, TR, 'alici@example.com', '+905321234568');
  return {
    seller,
    buyer,
    sellerId: decodeId(seller.user.id)!.uuid,
    buyerId: decodeId(buyer.user.id)!.uuid,
  };
}

const notifications = async (userId: string, type: string) =>
  db().notification.count({ where: { userId, type } });

describe('Puan ve yorumlar', () => {
  it('alıcı yazar, düzenler; satıcı yanıtlar; liste ve profil istatistiği', async () => {
    const { seller, buyer, sellerId, buyerId } = await users();
    const orderId = await seedOrder(sellerId, buyerId);
    const path = `/v1/orders/${orderId}/review`;

    const card = await http().get(path).set(bearer(buyer.accessToken)).expect(200);
    expect(card.body).toMatchObject({
      enabled: true,
      role: 'buyer',
      canWrite: true,
      canReply: false,
      review: null,
    });
    expect(new Date(card.body.deadline).getTime()).toBeGreaterThan(Date.now() + 29 * DAY_MS);
    const sellerCard = await http().get(path).set(bearer(seller.accessToken)).expect(200);
    expect(sellerCard.body).toMatchObject({ role: 'seller', canWrite: false, review: null });

    // Satıcı yazamaz; iletişim bilgisi ve engelleyen kural reddedilir.
    await http().post(path).set(bearer(seller.accessToken)).send({ rating: 5 }).expect(404);
    const contact = await http()
      .post(path)
      .set(bearer(buyer.accessToken))
      .send({ rating: 4, comment: 'Beni 0532 123 45 67 numarasından arayın' })
      .expect(400);
    expect(contact.body.fields).toEqual([{ field: 'comment', code: 'contact_info' }]);
    await http()
      .post(path)
      .set(bearer(buyer.accessToken))
      .send({ rating: 4, comment: 'kokain gibi geldi' })
      .expect(400);
    await http().post(path).set(bearer(buyer.accessToken)).send({ rating: 6 }).expect(400);

    const created = await http()
      .post(path)
      .set(bearer(buyer.accessToken))
      .send({ rating: 3, comment: '  Kargo   biraz geç geldi.  ' })
      .expect(201);
    expect(created.body).toMatchObject({
      rating: 3,
      comment: 'Kargo   biraz geç geldi.',
      status: 'PUBLISHED',
      locale: 'tr',
      reply: null,
    });
    expect(await notifications(sellerId, 'reviewReceived')).toBe(1);
    await http().post(path).set(bearer(buyer.accessToken)).send({ rating: 5 }).expect(409);

    // Düzenleme: yıldız ve metin değişir.
    const edited = await http()
      .patch(path)
      .set(bearer(buyer.accessToken))
      .send({ rating: 4, comment: 'Kargo biraz geç geldi ama ürün sağlam.' })
      .expect(200);
    expect(edited.body).toMatchObject({ rating: 4, status: 'PUBLISHED' });
    expect(edited.body.editedAt).not.toBeNull();

    // Satıcı yanıtı: bir kez; sonra alıcı düzenleyemez.
    const reviewId = created.body.id as string;
    await http()
      .post(`/v1/reviews/${reviewId}/reply`)
      .set(bearer(buyer.accessToken))
      .send({ text: 'Kendime yanıt' })
      .expect(404);
    const replied = await http()
      .post(`/v1/reviews/${reviewId}/reply`)
      .set(bearer(seller.accessToken))
      .send({ text: 'Geri bildiriminiz için teşekkürler.' })
      .expect(200);
    expect(replied.body.reply).toBe('Geri bildiriminiz için teşekkürler.');
    expect(await notifications(buyerId, 'reviewReply')).toBe(1);
    await http()
      .post(`/v1/reviews/${reviewId}/reply`)
      .set(bearer(seller.accessToken))
      .send({ text: 'İkinci yanıt' })
      .expect(409);
    await http().patch(path).set(bearer(buyer.accessToken)).send({ rating: 1 }).expect(409);
    const afterReply = await http().get(path).set(bearer(seller.accessToken)).expect(200);
    expect(afterReply.body).toMatchObject({ canReply: false, review: { rating: 4 } });

    // İki yorum daha: ortalama eşiği (3) aşılır.
    for (const rating of [5, 5]) {
      const id = await seedOrder(sellerId, buyerId, { title: 'Kahverengi çanta' });
      await http()
        .post(`/v1/orders/${id}/review`)
        .set(bearer(buyer.accessToken))
        .send({ rating })
        .expect(201);
    }
    const list = await http().get(`/v1/users/${seller.user.id}/reviews`).expect(200);
    expect(list.body.stats).toEqual({ average: 4.7, count: 3, distribution: [0, 0, 0, 1, 2] });
    expect(list.body.items).toHaveLength(3);
    expect(list.body.items[2]).toMatchObject({
      rating: 4,
      author: 'T*** K***',
      listingTitle: 'Siyah deri bot',
      edited: true,
      reply: 'Geri bildiriminiz için teşekkürler.',
    });
    const fives = await http().get(`/v1/users/${seller.user.id}/reviews?rating=5`).expect(200);
    expect(fives.body.items).toHaveLength(2);
    const profile = await http().get(`/v1/users/${seller.user.id}`).expect(200);
    expect(profile.body.stats).toMatchObject({ rating: 4.7, reviewCount: 3 });
  });

  it('fotoğraflı yorum: yükleme, liste, süzgeç, ürün puanı, düzenleme ve moderatör', async () => {
    const { seller, buyer, sellerId, buyerId } = await users();
    const orderId = await seedOrder(sellerId, buyerId);
    const path = `/v1/orders/${orderId}/review`;
    const auth = bearer(buyer.accessToken);
    const upload = async () => {
      const body = await sharp({
        create: { width: 900, height: 600, channels: 3, background: '#884422' },
      })
        .jpeg()
        .toBuffer();
      const ticket = await http()
        .post(`${path}/photos/uploads`)
        .set(auth)
        .send({ contentType: 'image/jpeg', size: body.length })
        .expect(201);
      h.storage.upload(ticket.body.key, body, 'image/jpeg');
      return ticket.body.key as string;
    };
    await http()
      .post(`${path}/photos/uploads`)
      .set(bearer(seller.accessToken))
      .send({ contentType: 'image/jpeg', size: 10 })
      .expect(409);
    await http()
      .post(`${path}/photos/uploads`)
      .set(auth)
      .send({ contentType: 'application/pdf', size: 10 })
      .expect(400);

    const created = await http()
      .post(path)
      .set(auth)
      .send({ rating: 5, photos: [await upload(), await upload()] })
      .expect(201);
    expect(created.body.photos).toHaveLength(2);
    const [first, second] = created.body.photos as { id: string; thumb: string }[];
    expect(first!.thumb).toMatch(/public\/reviews\/tr\/.+-320\.webp$/);
    // Yalnızca işlenmiş iki boy durur; geçici yüklemeler silindi.
    const stored = () => [...h.storage.objects.keys()].filter((key) => key.includes('reviews/'));
    expect(stored()).toHaveLength(4);

    // Fotoğrafsız ikinci yorum süzgeçte görünmez.
    const plain = await seedOrder(sellerId, buyerId);
    await http().post(`/v1/orders/${plain}/review`).set(auth).send({ rating: 3 }).expect(201);
    const listPath = `/v1/users/${seller.user.id}/reviews`;
    const all = await http().get(listPath).expect(200);
    expect(all.body).toMatchObject({ photoCount: 1, product: null });
    expect(all.body.items).toHaveLength(2);
    expect(all.body.gallery.map((p: { id: string }) => p.id)).toEqual([first!.id, second!.id]);
    const withPhotos = await http().get(`${listPath}?photos=true`).expect(200);
    expect(withPhotos.body.items).toHaveLength(1);
    const { listingId } = await db().order.findUniqueOrThrow({
      where: { id: decodeId(orderId)!.uuid },
    });
    const product = await http().get(`${listPath}?listing=${listingId}`).expect(200);
    expect(product.body.product).toEqual({ average: 5, count: 1 });
    expect(product.body.items).toHaveLength(1);
    await http().get(`${listPath}?listing=bozuk`).expect(404);

    // Düzenleme: ilk fotoğraf çıkar, yeni eklenen öne geçer; çıkanın dosyaları silinir.
    const edited = await http()
      .patch(path)
      .set(auth)
      .send({ rating: 4, photos: [await upload(), second!.id] })
      .expect(200);
    expect(edited.body.photos).toHaveLength(2);
    expect(edited.body.photos[1].id).toBe(second!.id);
    expect(stored()).toHaveLength(4);
    expect(stored().some((key) => key.includes(first!.id))).toBe(false);
    // Alan gelmezse fotoğraflar kalır.
    const textOnly = await http()
      .patch(path)
      .set(auth)
      .send({ rating: 4, comment: 'Kutusu sağlamdı.' })
      .expect(200);
    expect(textOnly.body.photos).toHaveLength(2);

    // Moderatör yalnızca fotoğrafları kaldırır; yorum kalır.
    await http()
      .post(`/v1/reviews/${created.body.id}/report`)
      .set(bearer(seller.accessToken))
      .send({ reason: 'PERSONAL_DATA' })
      .expect(204);
    const mod = bearer(await staffSession(h, 'moderator@example.com', ['MODERATOR'], ['TR']));
    const queue = await http().get('/v1/admin/tr/reviews').set(mod).expect(200);
    expect(queue.body.items[0].photos).toHaveLength(2);
    const decide = () =>
      http()
        .post(`/v1/admin/tr/reviews/${created.body.id}/decide`)
        .set(mod)
        .send({ decision: 'REMOVE_PHOTOS' });
    await decide().expect(200);
    await decide().expect(409);
    expect(stored()).toEqual([]);
    const after = await http().get(listPath).expect(200);
    expect(after.body).toMatchObject({ gallery: [], photoCount: 0 });
    expect(after.body.items).toHaveLength(2);
  });

  it('hak: satıcı kaynaklı iade evet; alıcının vazgeçmesi ve süresi dolan hayır', async () => {
    const { buyer, sellerId, buyerId } = await users();
    const auth = bearer(buyer.accessToken);
    const refunded = await seedOrder(sellerId, buyerId, {
      status: 'REFUNDED',
      event: 'autoRefunded',
    });
    await http()
      .post(`/v1/orders/${refunded}/review`)
      .set(auth)
      .send({ rating: 1, comment: 'Satıcı hiç kargolamadı.' })
      .expect(201);

    const pickup = await seedOrder(sellerId, buyerId, {
      status: 'REFUNDED',
      fulfillment: 'PICKUP',
      event: 'cancelledByBuyer',
    });
    const card = await http().get(`/v1/orders/${pickup}/review`).set(auth).expect(200);
    expect(card.body).toMatchObject({ canWrite: false, deadline: null });
    await http().post(`/v1/orders/${pickup}/review`).set(auth).send({ rating: 1 }).expect(403);

    const forfeited = await seedOrder(sellerId, buyerId, {
      fulfillment: 'DEPOSIT',
      event: 'depositForfeited',
    });
    await http().post(`/v1/orders/${forfeited}/review`).set(auth).send({ rating: 1 }).expect(403);

    const old = await seedOrder(sellerId, buyerId, {
      closedAt: new Date(Date.now() - 31 * DAY_MS),
    });
    await http().post(`/v1/orders/${old}/review`).set(auth).send({ rating: 1 }).expect(409);
  });

  it('şüpheli metin onaya düşer; şikâyet ve moderatör kararı; denetim kaydı', async () => {
    const { seller, buyer, sellerId, buyerId } = await users();
    const other = await withPhone(h, TR, 'okur@example.com', '+905321234569');
    const moderator = await staffSession(h, 'moderator@example.com', ['MODERATOR'], ['TR']);
    const mod = bearer(moderator);

    // "tabanca" REVIEW kuralı: yorum yalnızca yazara görünür, satıcıya bildirim gitmez.
    const flaggedOrder = await seedOrder(sellerId, buyerId);
    const flagged = await http()
      .post(`/v1/orders/${flaggedOrder}/review`)
      .set(bearer(buyer.accessToken))
      .send({ rating: 2, comment: 'Kutudan oyuncak tabanca çıktı' })
      .expect(201);
    expect(flagged.body.status).toBe('PENDING');
    expect(await notifications(sellerId, 'reviewReceived')).toBe(0);
    const sellerView = await http()
      .get(`/v1/orders/${flaggedOrder}/review`)
      .set(bearer(seller.accessToken))
      .expect(200);
    expect(sellerView.body.review).toBeNull();

    // Yayındaki yorum ve şikâyetler.
    const publicOrder = await seedOrder(sellerId, buyerId);
    const published = await http()
      .post(`/v1/orders/${publicOrder}/review`)
      .set(bearer(buyer.accessToken))
      .send({ rating: 1, comment: 'Berbat bir satıcı.' })
      .expect(201);
    const reportPath = `/v1/reviews/${published.body.id}/report`;
    await http()
      .post(reportPath)
      .set(bearer(buyer.accessToken))
      .send({ reason: 'OFFENSIVE' })
      .expect(400);
    await http()
      .post(reportPath)
      .set(bearer(other.accessToken))
      .send({ reason: 'OTHER' })
      .expect(400);
    await http()
      .post(reportPath)
      .set(bearer(seller.accessToken))
      .send({ reason: 'OFFENSIVE', note: 'Hakaret içeriyor' })
      .expect(204);
    await http()
      .post(reportPath)
      .set(bearer(seller.accessToken))
      .send({ reason: 'FALSE_CLAIM' })
      .expect(409);
    // Onay bekleyen yorum şikâyet edilemez (görünmüyor).
    await http()
      .post(`/v1/reviews/${flagged.body.id}/report`)
      .set(bearer(other.accessToken))
      .send({ reason: 'OFFENSIVE' })
      .expect(404);

    // Kuyruk: onay bekleyen ve şikâyetli; yetkisiz 403.
    await http().get('/v1/admin/tr/reviews').set(bearer(other.accessToken)).expect(403);
    const queue = await http().get('/v1/admin/tr/reviews').set(mod).expect(200);
    expect(queue.body.items.map((i: { status: string }) => i.status)).toEqual([
      'PENDING',
      'PUBLISHED',
    ]);
    expect(queue.body.items[0].flags).toEqual(['WEAPONS']);
    expect(queue.body.items[1].reports).toEqual([
      expect.objectContaining({ reason: 'OFFENSIVE', note: 'Hakaret içeriyor' }),
    ]);

    // Onay: yorum yayına girer, satıcı şimdi bildirim alır.
    await http()
      .post(`/v1/admin/tr/reviews/${flagged.body.id}/decide`)
      .set(mod)
      .send({ decision: 'PUBLISH' })
      .expect(200);
    expect(await notifications(sellerId, 'reviewReceived')).toBe(2);
    // Gizleme: gerekçe zorunlu ve yazara gider (DSA md. 17, ADR-0065); şikâyet işleme alınır,
    // yorum listeden ve ortalamadan çıkar.
    const short = await http()
      .post(`/v1/admin/tr/reviews/${published.body.id}/decide`)
      .set(mod)
      .send({ decision: 'HIDE', note: 'Hakaret' })
      .expect(400);
    expect(short.body.fields).toEqual([{ field: 'note', code: 'too_small' }]);
    const hidden = await http()
      .post(`/v1/admin/tr/reviews/${published.body.id}/decide`)
      .set(mod)
      .send({ decision: 'HIDE', note: 'Satıcıya yönelik hakaret içeriyor.' })
      .expect(200);
    expect(hidden.body.status).toBe('HIDDEN');
    const notice = await db().notification.findFirst({
      where: { userId: buyerId, type: 'reviewHidden' },
    });
    expect(notice?.data).toMatchObject({ note: 'Satıcıya yönelik hakaret içeriyor.' });
    await h.deliverNotifications();
    const mail = h.mail.sent.filter((m) => m.to === 'alici@example.com').at(-1)!;
    expect(mail.subject).toBe('Değerlendirmeniz gizlendi');
    expect(mail.text).toContain('Satıcıya yönelik hakaret içeriyor.');
    await http()
      .post(`/v1/admin/tr/reviews/${published.body.id}/decide`)
      .set(mod)
      .send({ decision: 'REMOVE_REPLY' })
      .expect(409);
    expect((await http().get('/v1/admin/tr/reviews').set(mod).expect(200)).body.items).toEqual([]);
    const list = await http().get(`/v1/users/${seller.user.id}/reviews`).expect(200);
    expect(list.body.items.map((i: { rating: number }) => i.rating)).toEqual([2]);
    expect(list.body.stats.count).toBe(1);
    expect(
      await db().reviewReport.findFirst({ select: { status: true, handledAt: true } }),
    ).toMatchObject({ status: 'ACTIONED', handledAt: expect.any(Date) });
    expect(await db().auditLog.count({ where: { action: 'review.moderated' } })).toBe(2);

    // Gizlenen yorum düzenlenemez (yıldız geri getirilemez).
    await http()
      .patch(`/v1/orders/${publicOrder}/review`)
      .set(bearer(buyer.accessToken))
      .send({ rating: 1 })
      .expect(409);
  });
});
