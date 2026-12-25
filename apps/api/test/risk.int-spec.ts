import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { account, ledger } from '../src/ledger/ledger.js';
import { PhotoProcessor } from '../src/listings/photo-processor.service.js';
import { PlacesService, placeId } from '../src/places/places.service.js';
import { PASSWORD, signedUp, staffSession, withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 7d (ADR-0047): dolandırıcılık skoru gerçek oturum geçmişiyle (özetlenmiş IP ve cihaz),
 * yüksek skorlu siparişte kazancın bekletilmesi, risk görevlisinin onayı ve reddi (iade, ilan
 * kaldırma, defter, kuruluş komutu) ve yüksek skorlu ilanın moderasyona düşmesi.
 */
const TR = 'tr.localhost';
const SHOES = stableId('category:fashion.shoes.women.sneakers');
const CARS = stableId('category:vehicles.cars');
const KADIKOY = placeId('TR', '34-kadikoy');
// 203.0.113.0/24: geliştirme taklidinde VPN/vekil sayılan belgeleme aralığı.
const VPN_IP = '203.0.113.5';
const HOME_IP = '198.51.100.20';

let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (session: Session) => ({ Authorization: `Bearer ${session.accessToken}` });
const uuid = (publicId: string) => publicId.replace(/^[a-z]{2}_/, '');
const db = () => h.databases.db('TR');
const client = (ip: string, device: string) => ({
  'X-Forwarded-For': ip,
  'X-Argus-Device': device,
});

beforeAll(async () => {
  // Testte istemci IP'si X-Forwarded-For ile verilir (web BFF'nin yaptığı gibi).
  h = await createHarness({ TRUST_PROXY: 'loopback' });
  await h.app.get(CatalogSeeder).seed('TR');
  await h.app.get(PlacesService).import('TR');
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

/** Belirli IP ve cihazdan giriş: oturum özetlenmiş IP ve cihazla kaydedilir. */
async function login(email: string, ip: string, device: string): Promise<Session> {
  const res = await http()
    .post('/v1/auth/login')
    .set('Host', TR)
    .set(client(ip, device))
    .send({ email, password: PASSWORD })
    .expect(200);
  return res.body as Session;
}

async function seller(email = 'satici@example.com', phone = '+905321234567'): Promise<Session> {
  const session = await withPhone(h, TR, email, phone);
  const auth = bearer(session);
  await http()
    .post('/v1/me/kyc/identity')
    .set(auth)
    .send({
      nationalId: '10000000146',
      firstName: 'Ayşe',
      lastName: 'Yılmaz',
      birthDate: '1990-01-15',
    })
    .expect(200);
  await http()
    .post('/v1/me/bank-accounts')
    .set(auth)
    .send({ iban: 'TR33 0006 1005 1978 6457 8413 26', holderName: 'Ayşe Yılmaz' })
    .expect(201);
  await http().post('/v1/me/seller-account').set(auth).expect(200);
  return session;
}

interface Deal {
  readonly owner: Session;
  readonly buyer: Session;
  readonly orderId: string;
  readonly listingId: string;
}

/**
 * Satıcı ve alıcı aynı cihazdan, alıcı VPN'den sipariş verir: ANONYMOUS_IP (20) + SAME_PARTY
 * (40) = 60, eşikte. Sipariş ödenir.
 */
async function riskyOrder(): Promise<Deal> {
  const owner = await seller();
  await login('satici@example.com', HOME_IP, 'shared-device-000001');
  const listing = await db().listing.create({
    data: {
      id: randomUUID(),
      sellerId: uuid(owner.user.id),
      categoryId: SHOES,
      status: 'ACTIVE',
      title: 'Siyah deri bot',
      description: 'Bir kez giyildi, kutusuyla birlikte gönderilir.',
      originalLocale: 'tr',
      priceMinor: 250_000n,
      currency: 'TRY',
      delivery: ['SHIPPING'],
      safePayment: true,
      publishedAt: new Date(),
      expiresAt: new Date(Date.now() + 30 * 86_400_000),
    },
  });
  await signedUp(h, TR, 'alici@example.com');
  const buyer = await login('alici@example.com', VPN_IP, 'shared-device-000001');
  await db().user.update({ where: { id: uuid(buyer.user.id) }, data: { kycLevel: 1 } });
  const created = await http()
    .post('/v1/orders')
    .set(bearer(buyer))
    .set(client(VPN_IP, 'shared-device-000001'))
    .set('Idempotency-Key', `key-${randomUUID()}`)
    .send({
      listingId: listing.id,
      fulfillment: 'SHIPPING',
      address: {
        kind: 'ADDRESS',
        fullName: 'Ali Veli',
        phone: '0532 765 43 21',
        placeId: KADIKOY,
        line: 'Bahariye Cad. No: 5 D: 3',
        postalCode: '34710',
      },
    })
    .expect(201);
  const orderId = created.body.order.id as string;
  const sessionRef = (created.body.checkout.redirectUrl as string).split('/').at(-1)!;
  await http()
    .post(`/v1/dev/payments/${sessionRef}/complete`)
    .send({ outcome: 'success' })
    .expect(200);
  return { owner, buyer, orderId, listingId: listing.id };
}

const notified = async (session: Session, type: string) =>
  db().notification.count({ where: { userId: uuid(session.user.id), type } });

describe('sipariş skoru ve kazanç bekletme', () => {
  it('yüksek skor: tamamlanınca kazanç bekler; görevli onaylayınca satıcıya geçer', async () => {
    const { owner, buyer, orderId } = await riskyOrder();
    const order = await db().order.findUniqueOrThrow({ where: { id: uuid(orderId) } });
    expect(order.riskScore).toBe(60);
    expect(order.riskHoldAt).not.toBeNull();
    const assessment = await db().riskAssessment.findUniqueOrThrow({
      where: { orderId: order.id },
    });
    expect(assessment).toMatchObject({ subject: 'ORDER', score: 60, review: true });
    expect((assessment.signals as { code: string }[]).map((s) => s.code)).toEqual([
      'ANONYMOUS_IP',
      'SAME_PARTY',
    ]);
    // Ham IP ve cihaz kimliği saklanmaz.
    const sessions = await db().session.findMany({ where: { userId: uuid(buyer.user.id) } });
    expect(JSON.stringify(sessions)).not.toContain('shared-device-000001');
    expect(JSON.stringify(sessions)).not.toContain(VPN_IP);

    const shipped = await http()
      .post(`/v1/orders/${orderId}/shipment`)
      .set(bearer(owner))
      .send({ mode: 'PLATFORM', carrier: 'yurtici' })
      .expect(200);
    for (const status of ['ACCEPTED', 'DELIVERED']) {
      await http()
        .post(`/v1/dev/shipments/tr/${shipped.body.shipment.trackingNumber}/advance`)
        .send({ status })
        .expect(200);
    }
    await http().post(`/v1/orders/${orderId}/approve`).set(bearer(buyer)).expect(200);
    const completed = await db().order.findUniqueOrThrow({ where: { id: order.id } });
    expect(completed.status).toBe('COMPLETED');
    expect(completed.payoutReleasedAt).toBeNull();
    const sellerId = uuid(owner.user.id);
    expect(await ledger.balance(db(), account.sellerAvailable(sellerId))).toBe(0n);
    expect(await db().paymentCommand.count({ where: { orderId: order.id } })).toBe(0);
    expect(await notified(owner, 'riskHeld')).toBe(1);
    const view = await http().get(`/v1/orders/${orderId}`).set(bearer(owner)).expect(200);
    expect(view.body.payoutReview).toBe(true);
    const buyerView = await http().get(`/v1/orders/${orderId}`).set(bearer(buyer)).expect(200);
    expect(buyerView.body.payoutReview).toBe(false);

    // Kuyruk yalnızca risk görevlisine (ve yöneticiye).
    const moderator = await staffSession(h, 'mod@example.com', ['MODERATOR'], ['TR']);
    await http()
      .get('/v1/admin/tr/risk')
      .set({ Authorization: `Bearer ${moderator}` })
      .expect(403);
    const risk = {
      Authorization: `Bearer ${await staffSession(h, 'risk@example.com', ['RISK'], ['TR'])}`,
    };
    const queue = await http().get('/v1/admin/tr/risk').set(risk).expect(200);
    expect(queue.body.items).toHaveLength(1);
    expect(queue.body.items[0]).toMatchObject({
      id: orderId,
      score: 60,
      payoutWaiting: true,
      overdue: false,
      actions: ['approve', 'reject'],
    });
    const detail = await http().get(`/v1/admin/tr/risk/${orderId}`).set(risk).expect(200);
    expect(detail.body.signals).toEqual([
      { code: 'ANONYMOUS_IP', weight: 20 },
      { code: 'SAME_PARTY', weight: 40 },
    ]);
    expect(detail.body.buyer).toMatchObject({ accountAgeDays: 0, kycLevel: 1 });
    // Kişisel veri yok.
    expect(JSON.stringify(detail.body)).not.toContain('alici@example.com');
    await http().get(`/v1/admin/bg/risk/${orderId}`).set(risk).expect(403);

    const approved = await http()
      .post(`/v1/admin/tr/risk/${orderId}/approve`)
      .set(risk)
      .send({})
      .expect(200);
    expect(approved.body).toMatchObject({ actions: [], review: { outcome: 'APPROVED' } });
    await http().post(`/v1/admin/tr/risk/${orderId}/approve`).set(risk).send({}).expect(409);
    const released = await db().order.findUniqueOrThrow({ where: { id: order.id } });
    expect(released.payoutReleasedAt).not.toBeNull();
    expect(await ledger.balance(db(), account.sellerAvailable(sellerId))).toBe(
      completed.sellerNetMinor,
    );
    expect(await db().paymentCommand.count({ where: { orderId: order.id, type: 'APPROVE' } })).toBe(
      1,
    );
    expect(await notified(owner, 'riskCleared')).toBe(1);
    expect(
      await db().auditLog.count({
        where: { targetId: order.id, action: { startsWith: 'risk.' } },
      }),
    ).toBe(2);
    expect((await http().get('/v1/admin/tr/risk').set(risk).expect(200)).body.items).toEqual([]);
    const done = await http().get('/v1/admin/tr/risk?view=reviewed').set(risk).expect(200);
    expect(done.body.items).toHaveLength(1);
  });

  it('ret: alıcıya tam iade, ilan kaldırılır; uyuşmazlık açıkken ret yok', async () => {
    const { owner, buyer, orderId, listingId } = await riskyOrder();
    const risk = {
      Authorization: `Bearer ${await staffSession(h, 'risk@example.com', ['RISK'], ['TR'])}`,
    };
    await http()
      .post(`/v1/admin/tr/risk/${orderId}/reject`)
      .set(risk)
      .send({ note: 'kısa' })
      .expect(400);
    const rejected = await http()
      .post(`/v1/admin/tr/risk/${orderId}/reject`)
      .set(risk)
      .send({ note: 'Alıcı ve satıcı aynı cihazdan, VPN ile; kendi kendine satış şüphesi.' })
      .expect(200);
    expect(rejected.body).toMatchObject({ status: 'REFUNDED', review: { outcome: 'REJECTED' } });
    const order = await db().order.findUniqueOrThrow({ where: { id: uuid(orderId) } });
    expect(order.riskNote).toContain('kendi kendine');
    expect(await db().paymentCommand.count({ where: { orderId: order.id, type: 'REFUND' } })).toBe(
      1,
    );
    expect(await ledger.balance(db(), account.escrow)).toBe(0n);
    expect(await ledger.balance(db(), account.refunds)).toBe(order.buyerTotalMinor);
    const listing = await db().listing.findUniqueOrThrow({ where: { id: listingId } });
    expect(listing).toMatchObject({ status: 'REJECTED', rejectCode: 'FRAUD' });
    expect(await notified(buyer, 'riskRejected')).toBe(1);
    expect(await notified(owner, 'riskRejected')).toBe(1);
    await http()
      .post(`/v1/admin/tr/risk/${orderId}/reject`)
      .set(risk)
      .send({ note: 'İkinci kez ret denemesi yapılıyor, olmamalı.' })
      .expect(409);

    // Uyuşmazlık açıkken: ret 409, onay mümkün.
    await h.reset();
    const second = await riskyOrder();
    const riskAgain = {
      Authorization: `Bearer ${await staffSession(h, 'risk@example.com', ['RISK'], ['TR'])}`,
    };
    await db().order.update({ where: { id: uuid(second.orderId) }, data: { status: 'DISPUTED' } });
    const blocked = await http()
      .post(`/v1/admin/tr/risk/${second.orderId}/reject`)
      .set(riskAgain)
      .send({ note: 'Uyuşmazlık açıkken ret denemesi yapılıyor burada.' })
      .expect(409);
    expect(blocked.body.code).toBe('risk.errors.disputeOpen');
    const queue = await http().get('/v1/admin/tr/risk').set(riskAgain).expect(200);
    expect(queue.body.items[0]).toMatchObject({ disputeOpen: true, actions: ['approve'] });
  });

  it('düşük skor: bekletme yok; yerel ağ adresi IP sinyali vermez', async () => {
    const owner = await seller();
    const listing = await db().listing.create({
      data: {
        id: randomUUID(),
        sellerId: uuid(owner.user.id),
        categoryId: SHOES,
        status: 'ACTIVE',
        title: 'Kahverengi bot',
        description: 'Temiz, az kullanılmış bot; kutusuyla gönderilir.',
        originalLocale: 'tr',
        priceMinor: 150_000n,
        currency: 'TRY',
        delivery: ['SHIPPING'],
        safePayment: true,
        publishedAt: new Date(),
        expiresAt: new Date(Date.now() + 30 * 86_400_000),
      },
    });
    const buyer = await signedUp(h, TR, 'alici@example.com');
    await db().user.update({ where: { id: uuid(buyer.user.id) }, data: { kycLevel: 1 } });
    await http()
      .post('/v1/orders')
      .set(bearer(buyer))
      .set(client('10.0.0.8', 'buyer-device-0000001'))
      .set('Idempotency-Key', `key-${randomUUID()}`)
      .send({
        listingId: listing.id,
        fulfillment: 'SHIPPING',
        address: {
          kind: 'ADDRESS',
          fullName: 'Ali Veli',
          phone: '0532 765 43 21',
          placeId: KADIKOY,
          line: 'Bahariye Cad. No: 5 D: 3',
          postalCode: '34710',
        },
      })
      .expect(201);
    const order = await db().order.findFirstOrThrow({ where: { listingId: listing.id } });
    expect(order).toMatchObject({ riskScore: 0, riskHoldAt: null });
  });
});

describe('ilan skoru', () => {
  /** Desenli fotoğraf (kopya fotoğraf işareti açmayacak kadar özgün). */
  const photo = () =>
    sharp({ create: { width: 1200, height: 900, channels: 3, background: '#2a6' } })
      .composite([
        {
          input: Buffer.from(
            '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900">' +
              '<rect x="100" y="100" width="500" height="300" fill="#fe1"/>' +
              '<circle cx="800" cy="600" r="200" fill="#319"/></svg>',
          ),
        },
      ])
      .jpeg()
      .toBuffer();

  it('yeni satıcı, VPN ve paylaşılan cihaz: ilan moderasyona düşer', async () => {
    await seller();
    // Aynı cihazdan iki başka hesap.
    for (const email of ['bir@example.com', 'iki@example.com']) {
      await signedUp(h, TR, email);
      await login(email, HOME_IP, 'farm-device-0000001');
    }
    const session = await login('satici@example.com', VPN_IP, 'farm-device-0000001');
    const auth = bearer(session);
    const draft = await http()
      .post('/v1/me/listings')
      .set('Host', TR)
      .set(auth)
      .send({
        categoryId: CARS,
        title: 'Sahibinden temiz Renault Clio',
        description: 'Bakımları yetkili serviste yapıldı, boyasız, değişensiz. Takas yok.',
        attributes: {
          brand: 'renault',
          series: 'renault-clio',
          year: 2019,
          km: 64_000,
          fuel: 'diesel',
          gear: 'manual',
          body: 'hatchback',
        },
        priceMinor: 85_000_000,
        delivery: [],
        placeId: KADIKOY,
      })
      .expect(201);
    const id = draft.body.id as string;
    const body = await photo();
    const ticket = await http()
      .post(`/v1/me/listings/${id}/photos/upload-url`)
      .set('Host', TR)
      .set(auth)
      .send({ contentType: 'image/jpeg', size: body.length })
      .expect(200);
    h.storage.upload(ticket.body.key, body, 'image/jpeg');
    const registered = await http()
      .post(`/v1/me/listings/${id}/photos`)
      .set('Host', TR)
      .set(auth)
      .send({ key: ticket.body.key })
      .expect(202);
    await h.app.get(PhotoProcessor).process('TR', registered.body.photo.id as string);

    await http()
      .post(`/v1/me/listings/${id}/publish`)
      .set('Host', TR)
      .set(auth)
      .set(client(VPN_IP, 'farm-device-0000001'))
      .expect(200, { status: 'PENDING_REVIEW' });
    const flags = await db().listingFlag.findMany({ where: { listingId: uuid(id) } });
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ source: 'FRAUD', code: 'FRAUD_SCORE' });
    expect(flags[0]!.excerpt).toBe('75: NEW_SELLER_HIGH_AMOUNT, SHARED_DEVICE, ANONYMOUS_IP');
    const assessment = await db().riskAssessment.findFirstOrThrow({
      where: { listingId: uuid(id) },
    });
    expect(assessment).toMatchObject({ subject: 'LISTING', score: 75, review: true });
  });
});
