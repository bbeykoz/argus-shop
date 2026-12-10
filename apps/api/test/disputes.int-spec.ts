import { randomUUID } from 'node:crypto';
import { getMarketConfig } from '@argus/config';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { account, ledger } from '../src/ledger/ledger.js';
import { PlacesService } from '../src/places/places.service.js';
import { OrderTimersService } from '../src/orders/order-timers.service.js';
import { signedUp, withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 7a (ADR-0044): uyuşmazlık açma, kanıt doğrulama ve taşıma, satıcının kabulü (iade
 * adresiyle), itirazı (hakeme), alıcının geri çekmesi ve yanıtsızlıkta otomatik tam iade.
 * Faz 7b (ADR-0045): iade kargo kodu, iadenin takibi, satıcının kontrolü, süre taramaları ve
 * iade kargosu ücretinin satıcıdan alınması (gerçek DB, defter ve kuruluş komutu dahil).
 */
const TR = 'tr.localhost';
const SHOES = stableId('category:fashion.shoes');
const HOUR = 3_600_000;
// 1×1 PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(64)]);
const FAKE_MP4 = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(64)]);

let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (session: Session) => ({ Authorization: `Bearer ${session.accessToken}` });
const uuid = (publicId: string) => publicId.replace(/^[a-z]{2}_/, '');
const db = () => h.databases.db('TR');

beforeAll(async () => {
  h = await createHarness();
  await h.app.get(CatalogSeeder).seed('TR');
  // Gerçek il/ilçe ağacı: sahte ilçe kök düzeyde kalıp il listesini bozmasın (listings.int-spec).
  await h.app.get(PlacesService).import('TR');
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

async function seller(): Promise<Session> {
  const session = await withPhone(h, TR, 'satici@example.com', '+905321234567');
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

async function place() {
  const existing = await db().place.findFirst({ where: { level: 2 } });
  if (existing) return existing.id;
  const created = await db().place.create({
    data: { id: randomUUID(), code: '34-test', level: 2, name: 'Kadıköy', nameLatin: 'Kadikoy' },
  });
  return created.id;
}

const address = async (fullName: string) => ({
  kind: 'ADDRESS',
  fullName,
  phone: '0532 765 43 21',
  placeId: await place(),
  line: 'Bahariye Cad. No: 5 D: 3',
  postalCode: '34710',
});

interface Deal {
  readonly owner: Session;
  readonly buyer: Session;
  readonly orderId: string;
  readonly listingId: string;
  readonly tracking: string;
}

/** Ödenmiş ve kargolanmış sipariş; `deliver` ile kargo teslim bildirir. */
async function shippedOrder(deliver = true): Promise<Deal> {
  const owner = await seller();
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
  const buyer = await signedUp(h, TR, 'alici@example.com');
  await db().user.update({ where: { id: uuid(buyer.user.id) }, data: { kycLevel: 1 } });
  const created = await http()
    .post('/v1/orders')
    .set(bearer(buyer))
    .set('Idempotency-Key', `key-${randomUUID()}`)
    .send({ listingId: listing.id, fulfillment: 'SHIPPING', address: await address('Ali Veli') })
    .expect(201);
  const orderId = created.body.order.id as string;
  const sessionRef = (created.body.checkout.redirectUrl as string).split('/').at(-1)!;
  await http()
    .post(`/v1/dev/payments/${sessionRef}/complete`)
    .send({ outcome: 'success' })
    .expect(200);
  const shipped = await http()
    .post(`/v1/orders/${orderId}/shipment`)
    .set(bearer(owner))
    .send({ mode: 'PLATFORM', carrier: 'yurtici' })
    .expect(200);
  const tracking = shipped.body.shipment.trackingNumber as string;
  for (const status of deliver ? ['ACCEPTED', 'DELIVERED'] : ['ACCEPTED']) {
    await http().post(`/v1/dev/shipments/tr/${tracking}/advance`).send({ status }).expect(200);
  }
  return { owner, buyer, orderId, listingId: listing.id, tracking };
}

/** İmzalı yükleme adresi alır ve tarayıcının yüklemesini taklit eder. */
async function upload(session: Session, orderId: string, body: Buffer, contentType: string) {
  const res = await http()
    .post(`/v1/orders/${orderId}/dispute/uploads`)
    .set(bearer(session))
    .send({ contentType, size: body.length })
    .expect(200);
  const key = res.body.key as string;
  h.storage.upload(key, body, contentType);
  return key;
}

const notified = async (session: Session, type: string) =>
  db().notification.count({ where: { userId: uuid(session.user.id), type } });

describe('uyuşmazlık: açma, kabul, geri çekme', () => {
  it('hasarlı ürün: kanıt zorunlu, sebep ilanla tutarlı; satıcı iade adresiyle kabul eder', async () => {
    const { owner, buyer, orderId } = await shippedOrder();
    const url = `/v1/orders/${orderId}/dispute`;
    const description = 'Kutudan çıktığında topuğu kırıktı, fotoğraflar ekte.';

    await http()
      .post(url)
      .set(bearer(buyer))
      .send({ reason: 'DAMAGED', description })
      .expect(422)
      .expect((res) => expect(res.body.code).toBe('dispute.errors.evidenceRequired'));
    const key = await upload(buyer, orderId, PNG, 'image/png');
    // Fiziksel üründe "kod çalışmıyor" seçilemez.
    await http()
      .post(url)
      .set(bearer(buyer))
      .send({ reason: 'NOT_WORKING', description, uploadKeys: [key] })
      .expect(400);
    // Başka siparişin önekindeki anahtar kabul edilmez.
    await http()
      .post(url)
      .set(bearer(buyer))
      .send({
        reason: 'DAMAGED',
        description,
        uploadKeys: [`uploads/disputes/tr/${randomUUID()}/${randomUUID()}`],
      })
      .expect(400);
    // Satıcı uyuşmazlık açamaz.
    await http()
      .post(url)
      .set(bearer(owner))
      .send({ reason: 'DAMAGED', description, uploadKeys: [key] })
      .expect(409);

    const opened = await http()
      .post(url)
      .set(bearer(buyer))
      .send({ reason: 'DAMAGED', description, uploadKeys: [key] })
      .expect(201);
    expect(opened.body).toMatchObject({
      reason: 'DAMAGED',
      status: 'AWAITING_SELLER',
      needsReturn: true,
      actions: ['withdraw'],
      evidence: [{ party: 'BUYER', kind: 'IMAGE', contentType: 'image/webp' }],
    });
    const deadline = new Date(opened.body.responseDeadline as string).getTime();
    expect(deadline - Date.parse(opened.body.createdAt as string)).toBeGreaterThan(47 * HOUR);
    // Görsel yeniden kodlanıp kalıcı yere taşındı; geçici yükleme silindi.
    expect(h.storage.objects.has(key)).toBe(false);
    const evidence = await db().disputeEvidence.findFirstOrThrow({});
    expect(evidence.key).toMatch(new RegExp(`^disputes/tr/${uuid(orderId)}/[0-9a-f-]{36}\\.webp$`));
    expect(h.storage.objects.has(evidence.key)).toBe(true);

    const order = await http().get(`/v1/orders/${orderId}`).set(bearer(buyer)).expect(200);
    expect(order.body.status).toBe('REFUND_REQUESTED');
    expect(await notified(owner, 'orderIssueReported')).toBe(1);
    // İkinci kez açılamaz.
    await http()
      .post(url)
      .set(bearer(buyer))
      .send({ reason: 'DAMAGED', description, uploadKeys: [] })
      .expect(409);

    const sellerView = await http().get(url).set(bearer(owner)).expect(200);
    expect(sellerView.body.actions).toEqual(['accept', 'contest']);
    expect(sellerView.body.evidence[0].url).toContain(evidence.key);

    // Ürün alıcıda: kabul iade adresi ister.
    await http().post(`${url}/accept`).set(bearer(owner)).send({}).expect(400);
    const accepted = await http()
      .post(`${url}/accept`)
      .set(bearer(owner))
      .send({ returnAddress: await address('Ayşe Yılmaz') })
      .expect(200);
    expect(accepted.body).toMatchObject({
      status: 'RETURN_PENDING',
      returnAddress: { fullName: 'Ayşe Yılmaz', phone: '+905327654321' },
    });
    expect(accepted.body.respondedAt).not.toBeNull();
    expect(
      Date.parse(accepted.body.returnDeadline as string) - Date.parse(accepted.body.respondedAt),
    ).toBe(5 * 24 * HOUR);
    // Alıcı satıcının adresini görmez: iadeyi platform koduyla gönderir.
    const buyerView = await http().get(url).set(bearer(buyer)).expect(200);
    expect(buyerView.body).toMatchObject({
      returnAddress: null,
      returnShipment: null,
      actions: ['shipReturn', 'withdraw'],
    });
    // Para hâlâ emanette; sipariş iade kargosunu bekler (Faz 7b).
    const still = await db().order.findUniqueOrThrow({ where: { id: uuid(orderId) } });
    expect(still.status).toBe('REFUND_REQUESTED');
    expect(await ledger.balance(db() as never, account.escrow)).toBe(still.buyerTotalMinor);
    expect(await notified(buyer, 'disputeAccepted')).toBe(1);
    await http().post(`${url}/contest`).set(bearer(owner)).send({}).expect(400);

    // Alıcı geri çeker: sipariş onaylanır, kazanç satıcıya.
    await http().post(`${url}/withdraw`).set(bearer(owner)).expect(409);
    const withdrawn = await http().post(`${url}/withdraw`).set(bearer(buyer)).expect(200);
    expect(withdrawn.body).toMatchObject({ status: 'RESOLVED', outcome: 'WITHDRAWN', actions: [] });
    const done = await db().order.findUniqueOrThrow({ where: { id: uuid(orderId) } });
    expect(done.status).toBe('COMPLETED');
    expect(await ledger.balance(db() as never, account.sellerAvailable(uuid(owner.user.id)))).toBe(
      done.sellerNetMinor,
    );
    expect(await ledger.trialBalance(db() as never)).toBe(0n);
  });
});

describe('uyuşmazlık: video kanıtı ve itiraz', () => {
  it('uzantısı değiştirilmiş video reddedilir; satıcı kanıtla itiraz eder, hakeme geçer', async () => {
    const { owner, buyer, orderId } = await shippedOrder();
    const url = `/v1/orders/${orderId}/dispute`;
    const description = 'Gelen ürün ilandaki fotoğraflardan farklı bir model.';
    // Satıcı uyuşmazlık açılmadan kanıt yükleyemez.
    await http()
      .post(`${url}/uploads`)
      .set(bearer(owner))
      .send({ contentType: 'image/png', size: 100 })
      .expect(409);
    await http()
      .post(`${url}/uploads`)
      .set(bearer(buyer))
      .send({ contentType: 'application/pdf', size: 100 })
      .expect(400);

    const fake = await upload(buyer, orderId, FAKE_MP4, 'video/mp4');
    await http()
      .post(url)
      .set(bearer(buyer))
      .send({ reason: 'NOT_AS_DESCRIBED', description, uploadKeys: [fake] })
      .expect(422)
      .expect((res) => expect(res.body.code).toBe('dispute.errors.evidenceInvalid'));
    expect(h.storage.objects.has(fake)).toBe(false);
    expect(await db().dispute.count()).toBe(0);

    const video = await upload(buyer, orderId, MP4, 'video/mp4');
    const opened = await http()
      .post(url)
      .set(bearer(buyer))
      .send({ reason: 'NOT_AS_DESCRIBED', description, uploadKeys: [video] })
      .expect(201);
    expect(opened.body.evidence).toMatchObject([{ kind: 'VIDEO', contentType: 'video/mp4' }]);
    expect(h.storage.objects.has(video)).toBe(false);

    await http()
      .post(`${url}/contest`)
      .set(bearer(owner))
      .send({ statement: 'Gönderdiğim ürün ilandakiyle aynı, seri numarası ekte.' })
      .expect(422);
    const proof = await upload(owner, orderId, PNG, 'image/png');
    const contested = await http()
      .post(`${url}/contest`)
      .set(bearer(owner))
      .send({
        statement: 'Gönderdiğim ürün ilandakiyle aynı, seri numarası ekte.',
        uploadKeys: [proof],
      })
      .expect(200);
    expect(contested.body).toMatchObject({
      status: 'IN_ARBITRATION',
      sellerStatement: 'Gönderdiğim ürün ilandakiyle aynı, seri numarası ekte.',
      evidence: [{ party: 'BUYER' }, { party: 'SELLER', kind: 'IMAGE' }],
    });
    const order = await db().order.findUniqueOrThrow({ where: { id: uuid(orderId) } });
    expect(order.status).toBe('DISPUTED');
    expect(await notified(buyer, 'disputeEscalated')).toBe(1);
    // Hakemdeyken satıcı artık kabul veya itiraz edemez; alıcı geri çekebilir.
    await http().post(`${url}/accept`).set(bearer(owner)).send({}).expect(409);
    expect((await http().get(url).set(bearer(buyer)).expect(200)).body.actions).toEqual([
      'withdraw',
    ]);
  });
});

describe('uyuşmazlık: ürün gelmedi ve yanıtsız satıcı', () => {
  it('kargo teslim bildirmezse süre sonra açılır; satıcı yanıtsızsa tam iade', async () => {
    const { owner, buyer, orderId, listingId } = await shippedOrder(false);
    const url = `/v1/orders/${orderId}/dispute`;
    const description = 'Kargo bir haftadır yolda görünüyor, ürün elime ulaşmadı.';
    await http()
      .post(url)
      .set(bearer(buyer))
      .send({ reason: 'NOT_ARRIVED', description })
      .expect(409)
      .expect((res) => expect(res.body.code).toBe('payment.errors.notYet'));
    // Süreyi geçmişe çek (7 gün beklemek yerine).
    await db().order.update({
      where: { id: uuid(orderId) },
      data: { notArrivedAt: new Date(Date.now() - 1000) },
    });
    // Teslim bildirilmeden yalnızca "gelmedi" denebilir.
    const key = await upload(buyer, orderId, PNG, 'image/png');
    await http()
      .post(url)
      .set(bearer(buyer))
      .send({ reason: 'DAMAGED', description, uploadKeys: [key] })
      .expect(400);
    // "Gelmedi"de kanıt isteğe bağlı.
    const opened = await http()
      .post(url)
      .set(bearer(buyer))
      .send({ reason: 'NOT_ARRIVED', description })
      .expect(201);
    expect(opened.body).toMatchObject({ status: 'AWAITING_SELLER', needsReturn: false });

    const timers = h.app.get(OrderTimersService);
    const deadline = new Date(opened.body.responseDeadline as string);
    expect((await timers.sweep('TR', new Date(deadline.getTime() - 1))).disputesAccepted).toBe(0);
    expect((await timers.sweep('TR', deadline)).disputesAccepted).toBe(1);
    expect((await timers.sweep('TR', deadline)).disputesAccepted).toBe(0);

    const order = await db().order.findUniqueOrThrow({ where: { id: uuid(orderId) } });
    expect(order.status).toBe('REFUNDED');
    const dispute = await db().dispute.findUniqueOrThrow({ where: { orderId: order.id } });
    expect(dispute).toMatchObject({
      status: 'RESOLVED',
      outcome: 'FULL_REFUND',
      refundMinor: order.buyerTotalMinor,
      respondedAt: null,
    });
    expect(await ledger.balance(db() as never, account.escrow)).toBe(0n);
    expect(await ledger.balance(db() as never, account.refunds)).toBe(order.buyerTotalMinor);
    expect(await ledger.trialBalance(db() as never)).toBe(0n);
    const command = await db().paymentCommand.findFirstOrThrow({
      where: { orderId: order.id, type: 'REFUND' },
    });
    expect(command.amountMinor).toBe(order.buyerTotalMinor);
    // İlan yeniden yayında; iki tarafa da bildirim.
    expect((await db().listing.findUniqueOrThrow({ where: { id: listingId } })).status).toBe(
      'ACTIVE',
    );
    expect(await notified(buyer, 'disputeRefunded')).toBe(1);
    expect(await notified(owner, 'disputeRefunded')).toBe(1);
    // Süre geçtikten sonra satıcı yanıt veremez.
    await http().post(`${url}/accept`).set(bearer(owner)).send({}).expect(409);
  });
});

interface ReturnDeal extends Deal {
  readonly url: string;
}

/** Hasarlı ürün uyuşmazlığı, satıcı iade adresiyle kabul etti. */
async function acceptedReturn(): Promise<ReturnDeal> {
  const deal = await shippedOrder();
  const url = `/v1/orders/${deal.orderId}/dispute`;
  const key = await upload(deal.buyer, deal.orderId, PNG, 'image/png');
  await http()
    .post(url)
    .set(bearer(deal.buyer))
    .send({
      reason: 'DAMAGED',
      description: 'Kutudan çıktığında topuğu kırıktı, fotoğraflar ekte.',
      uploadKeys: [key],
    })
    .expect(201);
  await http()
    .post(`${url}/accept`)
    .set(bearer(deal.owner))
    .send({ returnAddress: await address('Ayşe Yılmaz') })
    .expect(200);
  return { ...deal, url };
}

/** Alıcı iade kodunu alır; kargo firması teslim alır ve (isteğe bağlı) satıcıya teslim eder. */
async function shipBack(deal: ReturnDeal, statuses: readonly string[]) {
  const res = await http()
    .post(`${deal.url}/return`)
    .set(bearer(deal.buyer))
    .send({ carrier: 'yurtici' })
    .expect(200);
  const tracking = res.body.returnShipment.trackingNumber as string;
  for (const status of statuses) {
    await http().post(`/v1/dev/shipments/tr/${tracking}/advance`).send({ status }).expect(200);
  }
  return tracking;
}

const RETURN_COST = BigInt(getMarketConfig('TR').shipping.parcelPrices.M);
const balance = (ref: Parameters<typeof ledger.balance>[1]) => ledger.balance(db() as never, ref);

describe('uyuşmazlık: iade kargosu', () => {
  it('alıcı kod alır, iade teslim edilir, satıcı onaylar: tam iade, kargo ücreti satıcıdan', async () => {
    const deal = await acceptedReturn();
    const { owner, buyer, url } = deal;
    // Satıcı iade kodu alamaz; geçersiz firma reddedilir.
    await http().post(`${url}/return`).set(bearer(owner)).send({ carrier: 'yurtici' }).expect(409);
    await http().post(`${url}/return`).set(bearer(buyer)).send({ carrier: 'econt' }).expect(409);

    const first = await http()
      .post(`${url}/return`)
      .set(bearer(buyer))
      .send({ carrier: 'yurtici' })
      .expect(200);
    expect(first.body).toMatchObject({
      status: 'RETURN_PENDING',
      returnAddress: null,
      returnShipment: { carrier: 'yurtici', status: 'CREATED' },
      actions: ['withdraw'],
    });
    expect(first.body.returnShipment.shipmentCode).toMatch(/^DEV\d{8}$/);
    // Tekrar güvenli: aynı gönderi döner.
    const again = await http()
      .post(`${url}/return`)
      .set(bearer(buyer))
      .send({ carrier: 'yurtici' })
      .expect(200);
    expect(again.body.returnShipment).toEqual(first.body.returnShipment);
    expect(await db().shipment.count({ where: { kind: 'RETURN' } })).toBe(1);
    // Satıcı iade gönderisini ve kendi adresini görür.
    const sellerView = await http().get(url).set(bearer(owner)).expect(200);
    expect(sellerView.body.returnShipment.shipmentCode).toBe(
      first.body.returnShipment.shipmentCode,
    );
    expect(sellerView.body.returnAddress).toMatchObject({ fullName: 'Ayşe Yılmaz' });

    const tracking = first.body.returnShipment.trackingNumber as string;
    await http().post(`/v1/dev/shipments/tr/${tracking}/advance`).send({ status: 'ACCEPTED' });
    const moving = await http().get(url).set(bearer(buyer)).expect(200);
    expect(moving.body).toMatchObject({ status: 'RETURN_IN_TRANSIT', actions: [] });
    // İade hareketi siparişin durumunu değiştirmez.
    const order = await db().order.findUniqueOrThrow({ where: { id: uuid(deal.orderId) } });
    expect(order.status).toBe('REFUND_REQUESTED');

    await http().post(`/v1/dev/shipments/tr/${tracking}/advance`).send({ status: 'DELIVERED' });
    const delivered = await http().get(url).set(bearer(owner)).expect(200);
    expect(delivered.body).toMatchObject({
      status: 'AWAITING_INSPECTION',
      returnShipment: { status: 'DELIVERED' },
      actions: ['returnReceived', 'returnRejected'],
    });
    const window =
      Date.parse(delivered.body.inspectDeadline as string) -
      Date.parse(delivered.body.returnDeliveredAt as string);
    expect(window).toBeGreaterThanOrEqual(48 * HOUR - 1000);
    expect(await notified(owner, 'disputeReturnDelivered')).toBe(1);
    // Tekrar gelen teslim bildirimi süreyi yeniden başlatmaz.
    await http().post(`/v1/dev/shipments/tr/${tracking}/advance`).send({ status: 'DELIVERED' });
    expect(await notified(owner, 'disputeReturnDelivered')).toBe(1);

    await http().post(`${url}/return/received`).set(bearer(buyer)).expect(409);
    const done = await http().post(`${url}/return/received`).set(bearer(owner)).expect(200);
    expect(done.body).toMatchObject({
      status: 'RESOLVED',
      outcome: 'FULL_REFUND',
      returnShipping: { amountMinor: Number(RETURN_COST), currency: 'TRY' },
      actions: [],
    });
    // Alıcı satıcının ödediği kargo ücretini görmez.
    expect((await http().get(url).set(bearer(buyer)).expect(200)).body.returnShipping).toBeNull();
    const refunded = await db().order.findUniqueOrThrow({ where: { id: order.id } });
    expect(refunded.status).toBe('REFUNDED');
    expect(await balance(account.escrow)).toBe(0n);
    expect(await balance(account.refunds)).toBe(refunded.buyerTotalMinor);
    expect(await balance(account.sellerAvailable(uuid(owner.user.id)))).toBe(-RETURN_COST);
    expect(await balance(account.shipping)).toBe(RETURN_COST);
    expect(await ledger.trialBalance(db() as never)).toBe(0n);
    expect(await notified(buyer, 'disputeRefunded')).toBe(1);
    expect((await db().listing.findUniqueOrThrow({ where: { id: deal.listingId } })).status).toBe(
      'ACTIVE',
    );
    await http().post(`${url}/return/received`).set(bearer(owner)).expect(409);
  });

  it('alıcı süresinde kargoya vermezse hatırlatılır, sonra satıcı lehine kapanır', async () => {
    const deal = await acceptedReturn();
    const { owner, buyer, url } = deal;
    const timers = h.app.get(OrderTimersService);
    const dispute = await db().dispute.findUniqueOrThrow({
      where: { orderId: uuid(deal.orderId) },
    });
    const deadline = dispute.returnDeadline!;
    const early = new Date(deadline.getTime() - 25 * HOUR);
    const soon = new Date(deadline.getTime() - 23 * HOUR);
    expect((await timers.sweep('TR', early)).returnReminders).toBe(0);
    expect((await timers.sweep('TR', soon)).returnReminders).toBe(1);
    expect((await timers.sweep('TR', soon)).returnReminders).toBe(0);
    expect(await notified(buyer, 'disputeReturnSoon')).toBe(1);

    // Kod alındı ama kargoya verilmedi: kargo firması teslim almadığını söylüyor.
    const tracking = await shipBack(deal, []);
    expect((await timers.sweep('TR', new Date(deadline.getTime() - 1))).returnsExpired).toBe(0);
    expect((await timers.sweep('TR', deadline)).returnsExpired).toBe(1);
    expect((await timers.sweep('TR', deadline)).returnsExpired).toBe(0);

    const order = await db().order.findUniqueOrThrow({ where: { id: dispute.orderId } });
    expect(order.status).toBe('COMPLETED');
    expect(await db().dispute.findUniqueOrThrow({ where: { id: dispute.id } })).toMatchObject({
      status: 'RESOLVED',
      outcome: 'SELLER_FAVOR',
      returnShippingMinor: null,
    });
    expect(await balance(account.sellerAvailable(uuid(owner.user.id)))).toBe(order.sellerNetMinor);
    expect(await ledger.trialBalance(db() as never)).toBe(0n);
    expect(await notified(buyer, 'disputeReturnExpired')).toBe(1);
    expect(await notified(owner, 'orderCompleted')).toBe(1);
    expect((await db().listing.findUniqueOrThrow({ where: { id: deal.listingId } })).status).toBe(
      'SOLD',
    );
    // Geç gelen kargo hareketi kapanmış uyuşmazlığı açmaz.
    await http().post(`/v1/dev/shipments/tr/${tracking}/advance`).send({ status: 'ACCEPTED' });
    expect((await db().dispute.findUniqueOrThrow({ where: { id: dispute.id } })).status).toBe(
      'RESOLVED',
    );
    await http().post(`${url}/return`).set(bearer(buyer)).send({ carrier: 'yurtici' }).expect(200);
  });

  it('süre dolduğunda kargo teslim almışsa iade yolda sayılır, kapanmaz', async () => {
    const deal = await acceptedReturn();
    await shipBack(deal, []);
    // Teslim alındı bildirimi işlenmemiş gibi: gönderi kargoda, uyuşmazlık hâlâ iade bekliyor.
    await db().shipment.updateMany({ where: { kind: 'RETURN' }, data: { status: 'ACCEPTED' } });
    const dispute = await db().dispute.findUniqueOrThrow({
      where: { orderId: uuid(deal.orderId) },
    });
    const timers = h.app.get(OrderTimersService);
    expect((await timers.sweep('TR', dispute.returnDeadline!)).returnsExpired).toBe(0);
    expect((await db().dispute.findUniqueOrThrow({ where: { id: dispute.id } })).status).toBe(
      'RETURN_IN_TRANSIT',
    );
    const order = await db().order.findUniqueOrThrow({ where: { id: dispute.orderId } });
    expect(order.status).toBe('REFUND_REQUESTED');
  });

  it('satıcı iadeye kanıtla itiraz eder: hakeme geçer, para emanette', async () => {
    const deal = await acceptedReturn();
    const { owner, buyer, url } = deal;
    await shipBack(deal, ['ACCEPTED', 'DELIVERED']);
    const statement = 'Gelen kutunun içinden başka bir ayakkabı çıktı, fotoğraflar ekte.';
    await http().post(`${url}/return/rejected`).set(bearer(owner)).send({ statement }).expect(422);
    const proof = await upload(owner, deal.orderId, PNG, 'image/png');
    // Alıcı bu aşamada kanıt yükleyemez.
    await http()
      .post(`${url}/uploads`)
      .set(bearer(buyer))
      .send({ contentType: 'image/png', size: 100 })
      .expect(409);
    const rejected = await http()
      .post(`${url}/return/rejected`)
      .set(bearer(owner))
      .send({ statement, uploadKeys: [proof] })
      .expect(200);
    expect(rejected.body).toMatchObject({
      status: 'IN_ARBITRATION',
      sellerStatement: statement,
      evidence: [{ party: 'BUYER' }, { party: 'SELLER' }],
      actions: [],
    });
    const order = await db().order.findUniqueOrThrow({ where: { id: uuid(deal.orderId) } });
    expect(order.status).toBe('DISPUTED');
    expect(await balance(account.escrow)).toBe(order.buyerTotalMinor);
    expect(await notified(buyer, 'disputeEscalated')).toBe(1);
  });

  it('satıcı kontrol süresinde yanıt vermezse tam iade; iade alıcıya geri dönerse hakem', async () => {
    const first = await acceptedReturn();
    await shipBack(first, ['ACCEPTED', 'DELIVERED']);
    const dispute = await db().dispute.findUniqueOrThrow({
      where: { orderId: uuid(first.orderId) },
    });
    const timers = h.app.get(OrderTimersService);
    const deadline = dispute.inspectDeadline!;
    expect((await timers.sweep('TR', new Date(deadline.getTime() - 1))).inspectionsExpired).toBe(0);
    expect((await timers.sweep('TR', deadline)).inspectionsExpired).toBe(1);
    expect(await db().dispute.findUniqueOrThrow({ where: { id: dispute.id } })).toMatchObject({
      status: 'RESOLVED',
      outcome: 'FULL_REFUND',
      returnShippingMinor: RETURN_COST,
    });
    expect(await balance(account.sellerAvailable(uuid(first.owner.user.id)))).toBe(-RETURN_COST);
    await http().post(`${first.url}/return/received`).set(bearer(first.owner)).expect(409);

    await h.reset();
    const second = await acceptedReturn();
    await shipBack(second, ['ACCEPTED', 'RETURNED']);
    const back = await db().dispute.findUniqueOrThrow({ where: { orderId: uuid(second.orderId) } });
    expect(back.status).toBe('IN_ARBITRATION');
    const order = await db().order.findUniqueOrThrow({ where: { id: back.orderId } });
    expect(order.status).toBe('DISPUTED');
  });
});
