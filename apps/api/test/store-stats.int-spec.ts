import { randomUUID } from 'node:crypto';
import { decodeId } from '@argus/types';
import request from 'supertest';
import type { Fulfillment, OrderStatus } from '../src/generated/prisma/client.js';
import { withPhone } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 6h uçtan uca: mağaza sayfası istatistikleri (gerçek SQL, Redis önbelleği) ve çevrimiçi
 * durumunu gizleme (ADR-0043).
 */
const TR = 'tr.localhost';
const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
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

interface Seed {
  readonly status: OrderStatus;
  readonly fulfillment: Fulfillment;
  readonly event?: string;
  readonly createdAt?: Date;
  readonly paidAt?: Date;
  readonly shippedAt?: Date;
  readonly deliveredAt?: Date;
}

async function seedOrder(sellerId: string, seed: Seed): Promise<void> {
  const order = await db().order.create({
    data: {
      listingId: randomUUID(),
      listingTitle: 'Test ilanı',
      sellerId,
      buyerId: randomUUID(),
      fulfillment: seed.fulfillment,
      status: seed.status,
      currency: 'TRY',
      itemMinor: 10_000n,
      shippingMinor: 0n,
      buyerTotalMinor: 10_000n,
      sellerCommissionMinor: 500n,
      sellerNetMinor: 9_500n,
      paymentDeadline: new Date(Date.now() + 30 * MINUTE_MS),
      ...(seed.createdAt ? { createdAt: seed.createdAt } : {}),
      paidAt: seed.paidAt ?? null,
      shippedAt: seed.shippedAt ?? null,
      deliveredAt: seed.deliveredAt ?? null,
    },
  });
  if (seed.event) {
    await db().orderEvent.create({
      data: { orderId: order.id, event: seed.event, to: seed.status, actor: 'SYSTEM' },
    });
  }
}

describe('Mağaza istatistikleri', () => {
  it('son 90 gün: tamamlanan, satıcı kaynaklı başarısızlık ve teslim süreleri', async () => {
    const { user } = await withPhone(h, TR, 'satici@example.com', '+905321234567');
    const sellerId = decodeId(user.id)!.uuid;
    const paidAt = new Date(Date.now() - 2 * DAY_MS);
    const after = (ms: number) => new Date(paidAt.getTime() + ms);

    // Dijital: 5 tamamlanan, ödeme → teslim ortalaması 2 dakika.
    for (const minutes of [1, 3, 2, 2, 2]) {
      await seedOrder(sellerId, {
        status: 'COMPLETED',
        fulfillment: 'DIGITAL',
        paidAt,
        deliveredAt: after(minutes * MINUTE_MS),
      });
    }
    // Fiziksel: 1 tamamlanan (kargolama süresi eşiğin altında kalır).
    await seedOrder(sellerId, {
      status: 'COMPLETED',
      fulfillment: 'SHIPPING',
      paidAt,
      shippedAt: after(DAY_MS),
    });
    // Satıcı kaynaklı: satıcı iptali ve kargolama süresi geçtikten sonra alıcı iptali.
    await seedOrder(sellerId, {
      status: 'CANCELLED',
      fulfillment: 'SHIPPING',
      event: 'cancelledBySeller',
      paidAt,
    });
    await seedOrder(sellerId, {
      status: 'REFUNDED',
      fulfillment: 'SHIPPING',
      event: 'cancelledByBuyer',
      paidAt,
    });
    // Sayılmayanlar: elden teslimde alıcı iptali, ödenmeyen sipariş, pencere dışı satış.
    await seedOrder(sellerId, {
      status: 'CANCELLED',
      fulfillment: 'PICKUP',
      event: 'cancelledByBuyer',
      paidAt,
    });
    await seedOrder(sellerId, {
      status: 'CANCELLED',
      fulfillment: 'SHIPPING',
      event: 'paymentExpired',
    });
    await seedOrder(sellerId, {
      status: 'COMPLETED',
      fulfillment: 'DIGITAL',
      createdAt: new Date(Date.now() - 100 * DAY_MS),
    });
    // Başka satıcının siparişi.
    await seedOrder(randomUUID(), { status: 'COMPLETED', fulfillment: 'DIGITAL' });

    const res = await http().get(`/v1/users/${user.id}`).expect(200);
    expect(res.body.stats).toEqual({
      windowDays: 90,
      // Dönemden önceki satış yalnızca toplamda sayılır.
      totalSales: 7,
      completedSales: 6,
      successRate: 0.75,
      digitalDeliveryMinutes: 2,
      shippingMinutes: null,
      rating: null,
      reviewCount: 0,
      // 7 satış bronza yeter; başarı oranı 0,8'in altında olduğu için seviye yok.
      level: null,
    });

    // Sonuç önbellekte: yeni sipariş süre dolana kadar görünmez.
    await seedOrder(sellerId, { status: 'COMPLETED', fulfillment: 'DIGITAL' });
    const cached = await http().get(`/v1/users/${user.id}`).expect(200);
    expect(cached.body.stats.completedSales).toBe(6);
  });

  it('siparişi olmayan satıcı: sıfır satış, oran ve süreler boş', async () => {
    const { user } = await withPhone(h, TR, 'yeni@example.com', '+905321234568');
    const res = await http().get(`/v1/users/${user.id}`).expect(200);
    expect(res.body.stats).toMatchObject({
      totalSales: 0,
      level: null,
      completedSales: 0,
      successRate: null,
      digitalDeliveryMinutes: null,
      shippingMinutes: null,
    });
  });
});

describe('Çevrimiçi durumunu gizleme', () => {
  it('gizleyen kullanıcının profilinde durum null, açınca geri gelir', async () => {
    const { accessToken, user } = await withPhone(h, TR, 'gizli@example.com', '+905321234569');
    const visible = await http().get(`/v1/users/${user.id}`).expect(200);
    expect(visible.body.presence).toEqual({ online: false, lastSeenAt: null });

    const hidden = await http()
      .patch('/v1/me/profile')
      .set(bearer(accessToken))
      .send({ showOnlineStatus: false })
      .expect(200);
    expect(hidden.body.showOnlineStatus).toBe(false);
    expect((await http().get(`/v1/users/${user.id}`).expect(200)).body.presence).toBeNull();

    await http()
      .patch('/v1/me/profile')
      .set(bearer(accessToken))
      .send({ showOnlineStatus: true })
      .expect(200);
    expect((await http().get(`/v1/users/${user.id}`).expect(200)).body.presence).toEqual({
      online: false,
      lastSeenAt: null,
    });
  });
});
