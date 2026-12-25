import type { Client } from '@elastic/elasticsearch';
import { getMarketConfig } from '@argus/config';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { InvoicesService } from '../src/invoices/invoices.service.js';
import { account, ledger } from '../src/ledger/ledger.js';
import { localDate } from '../src/orders/deadlines.js';
import { SearchIndexService } from '../src/search/search-index.service.js';
import { SearchIndexer } from '../src/search/search-indexer.service.js';
import { StoreSubscriptionsService } from '../src/stores/store-subscriptions.service.js';
import { staffSession, withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 8f (ADR-0057): kurumsal mağaza abonelikleri. Onaylı kurumsal satıcı vitrin açar, planı
 * peşin (cüzdan veya kart) alır. Vasıtada ücretsiz kota planla yükselir; mağaza adı arama
 * kartında ve "sadece mağazalar" süzgecinde görünür. Otomatik yenileme cüzdandan; alımlar
 * aylık faturaya girer; finans ekibi uzatır ve iptal eder.
 */
const TR = 'tr.localhost';
const CARS = stableId('category:vehicles.cars');
const plans = getMarketConfig('TR').stores.plans;
const price = (code: string, months: number) =>
  plans.find((p) => p.code === code)!.periods.find((p) => p.months === months)!.priceMinor;
const GALLERY_1 = price('gallery', 1);
const OFFICE_3 = price('realEstateOffice', 3);
const DAY = 86_400_000;

let h: Harness;
let indexer: SearchIndexer;
let es: Client;
let alias: string;
const db = () => h.databases.db('TR');
const http = () => request(h.app.getHttpServer());
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const sync = () => indexer.drain('TR', { refresh: true });

beforeAll(async () => {
  h = await createHarness({ LISTING_REVIEW_MODE: 'auto', OCR_ENABLED: 'false' });
  await h.app.get(CatalogSeeder).seed('TR');
  indexer = h.app.get(SearchIndexer);
  const index = h.app.get(SearchIndexService);
  es = index.client;
  alias = index.alias('TR');
});
afterAll(async () => {
  const indices = Object.keys(await es.indices.get({ index: `${alias}-*` }));
  if (indices.length > 0) await es.indices.delete({ index: indices });
  await h.close();
});
beforeEach(async () => {
  await h.reset();
  await indexer.reindex('TR');
});

const uuidOf = (session: Session) => session.user.id.replace(/^[a-z]{2}_/, '');

/** Onaylı kurumsal satıcı (KYC 3), alt üye işyeri ve cüzdan bakiyesiyle. */
async function business(email: string, phone: string, balance: bigint) {
  const session = await withPhone(h, TR, email, phone);
  const id = uuidOf(session);
  await db().user.update({ where: { id }, data: { kycLevel: 3, type: 'BUSINESS' } });
  await db().businessProfile.create({
    data: {
      userId: id,
      taxIdType: 'VKN',
      taxIdHash: `hash-${id}`,
      taxIdEnc: 'enc',
      legalName: 'Yıldız Otomotiv Ltd. Şti.',
      addressLine: 'Bağdat Cad. 1',
      city: 'İstanbul',
      status: 'APPROVED',
    },
  });
  await db().subMerchant.create({
    data: { userId: id, provider: 'dev', providerRef: `dev-sm-${id}`, status: 'ACTIVE' },
  });
  await ledger.post(db(), {
    kind: 'test_credit',
    idempotencyKey: `test:store-credit:${id}`,
    currency: 'TRY',
    lines: [
      { account: account.escrow, amountMinor: -balance },
      { account: account.sellerAvailable(id), amountMinor: balance },
    ],
  });
  return { session, id, auth: bearer(session.accessToken) };
}

async function listing(sellerId: string, title: string, status: 'ACTIVE' | 'PASSIVE' = 'ACTIVE') {
  const row = await db().listing.create({
    data: {
      sellerId,
      categoryId: CARS,
      title,
      description: 'Açıklama metni en az birkaç kelime içerir.',
      originalLocale: 'tr',
      currency: 'TRY',
      priceMinor: 50_000_000n,
      status,
      publishedAt: new Date(),
      expiresAt: new Date(Date.now() + 30 * DAY),
      attributes: {},
    },
  });
  return row.id;
}

const subscribe = (
  auth: Record<string, string>,
  key: string,
  body: { plan: string; months: number; method: 'CARD' | 'WALLET' },
  status = 200,
) =>
  http()
    .post('/v1/me/store/subscriptions')
    .set('Host', TR)
    .set(auth)
    .set('Idempotency-Key', key)
    .send({ ...body, expectedPriceMinor: price(body.plan, body.months) })
    .expect(status)
    .then((response) => response.body);

const openStore = (auth: Record<string, string>) =>
  http()
    .put('/v1/me/store')
    .set('Host', TR)
    .set(auth)
    .send({ slug: 'oto-yildiz', name: 'Oto Yıldız', about: 'Kadıköy galerisi' })
    .expect(200);

describe('kurumsal mağaza abonelikleri', () => {
  it('vitrin, kota, cüzdan ve kartla abonelik, arama kartı ve süzgeci, mağaza sayfası', async () => {
    const seller = await business('galeri@example.com', '+905321112255', 10_000_000n);
    const before = await http().get('/v1/me/store').set('Host', TR).set(seller.auth).expect(200);
    expect(before.body).toMatchObject({
      businessStatus: 'APPROVED',
      store: null,
      subscriptions: [],
    });
    expect(before.body.quotas).toEqual(
      expect.arrayContaining([{ category: 'vehicles', limit: 3, used: 0 }]),
    );

    // Bireysel satıcı (KYC 1) vitrin açamaz.
    const individual = await withPhone(h, TR, 'birey@example.com', '+905321112266');
    await http()
      .put('/v1/me/store')
      .set('Host', TR)
      .set(bearer(individual.accessToken))
      .send({ slug: 'birey', name: 'Birey' })
      .expect(403);

    // Abonelikten önce vitrin gerekir.
    const noStore = await subscribe(
      seller.auth,
      'store-int-0000',
      { plan: 'gallery', months: 1, method: 'WALLET' },
      409,
    );
    expect(noStore.code).toBe('profile.errors.storeRequired');
    await openStore(seller.auth);

    // Ücretsiz kota: 3 aktif vasıta ilanı; dördüncü etkinleştirilemez.
    for (const n of [1, 2, 3]) await listing(seller.id, `Renault Clio ${n}`);
    const fourth = await listing(seller.id, 'Renault Clio 4', 'PASSIVE');
    const blocked = await http()
      .post(`/v1/me/listings/${fourth}/activate`)
      .set('Host', TR)
      .set(seller.auth)
      .expect(409);
    expect(blocked.body.code).toBe('listing.errors.quotaExceeded');
    const other = await withPhone(h, TR, 'diger@example.com', '+905321112277');
    await listing(uuidOf(other), 'Renault Clio bireysel');
    await sync();
    const plain = await http().get('/v1/search').query({ q: 'clio' }).set('Host', TR).expect(200);
    expect(plain.body.items).toHaveLength(4);
    expect(plain.body.items.every((c: { store: unknown }) => c.store === null)).toBe(true);

    const paid = await subscribe(seller.auth, 'store-int-0001', {
      plan: 'gallery',
      months: 1,
      method: 'WALLET',
    });
    expect(paid).toMatchObject({
      redirectUrl: null,
      purchase: { status: 'PAID', plan: 'gallery', amount: { amountMinor: GALLERY_1 } },
    });
    await http()
      .post(`/v1/me/listings/${fourth}/activate`)
      .set('Host', TR)
      .set(seller.auth)
      .expect(200);

    // Abonelik tetikleyicisi satıcının ilanlarını yeniden dizinletir.
    await sync();
    const all = await http().get('/v1/search').query({ q: 'clio' }).set('Host', TR).expect(200);
    expect(all.body.items).toHaveLength(5);
    const stores = await http()
      .get('/v1/search')
      .query({ q: 'clio', store: 'true' })
      .set('Host', TR)
      .expect(200);
    expect(stores.body.items).toHaveLength(4);
    expect(stores.body.items[0].store).toMatchObject({ slug: 'oto-yildiz', name: 'Oto Yıldız' });

    const page = await http().get('/v1/stores/oto-yildiz').set('Host', TR).expect(200);
    expect(page.body).toMatchObject({
      slug: 'oto-yildiz',
      name: 'Oto Yıldız',
      about: 'Kadıköy galerisi',
      sellerId: seller.session.user.id,
      plans: ['gallery'],
      categories: ['vehicles'],
    });
    await http().get('/v1/stores/yok-boyle').set('Host', TR).expect(404);
    // Satıcı kartı ve profil mağazaya bağlanır.
    const profile = await http().get(`/v1/users/${seller.session.user.id}`).expect(200);
    expect(profile.body.store).toEqual({ slug: 'oto-yildiz', name: 'Oto Yıldız' });

    // Kartla ikinci plan: kuruluş sayfası ve imzalı bildirim.
    const started = await subscribe(seller.auth, 'store-int-0002', {
      plan: 'realEstateOffice',
      months: 3,
      method: 'CARD',
    });
    expect(started.purchase).toMatchObject({
      status: 'PENDING',
      amount: { amountMinor: OFFICE_3 },
    });
    const session = (started.redirectUrl as string).split('/').at(-1)!;
    const devPage = await http().get(`/v1/dev/payments/${session}`).expect(200);
    expect(devPage.body).toMatchObject({
      purpose: 'store',
      status: 'PENDING',
      listingTitle: 'Oto Yıldız',
      listingId: null,
      orderId: null,
    });
    const done = await http()
      .post(`/v1/dev/payments/${session}/complete`)
      .send({ outcome: 'success' })
      .expect(200);
    expect(done.body).toEqual({ status: 'SUCCEEDED' });
    expect(await ledger.balance(db(), account.subscriptionRevenue)).toBe(
      BigInt(GALLERY_1 + OFFICE_3),
    );
    expect(await ledger.trialBalance(db())).toBe(0n);

    const renew = await http()
      .patch('/v1/me/store/subscriptions/gallery')
      .set('Host', TR)
      .set(seller.auth)
      .send({ autoRenew: true })
      .expect(200);
    expect(renew.body).toMatchObject({ plan: 'gallery', autoRenew: true, active: true });
    const after = await http().get('/v1/me/store').set('Host', TR).set(seller.auth).expect(200);
    expect(after.body.subscriptions.map((s: { plan: string }) => s.plan)).toEqual([
      'gallery',
      'realEstateOffice',
    ]);
    expect(after.body.quotas).toEqual(
      expect.arrayContaining([
        { category: 'vehicles', limit: 100, used: 4 },
        { category: 'realEstate', limit: 200, used: 0 },
      ]),
    );
  });

  it('otomatik yenileme, aylık fatura, finans ekranı, iptal sonrası kota ve sayfa', async () => {
    const seller = await business('ofis@example.com', '+905321112288', 10_000_000n);
    await openStore(seller.auth);
    await subscribe(seller.auth, 'store-int-0010', {
      plan: 'gallery',
      months: 1,
      method: 'WALLET',
    });
    const subscription = await db().storeSubscription.findFirstOrThrow();
    await db().storeSubscription.update({
      where: { id: subscription.id },
      data: { autoRenew: true, endsAt: new Date(Date.now() + 3600_000) },
    });

    const run = await h.app.get(StoreSubscriptionsService).runRenewals('TR');
    expect(run).toMatchObject({ renewed: 1, failed: 0 });
    expect(await db().storePurchase.count({ where: { renewal: true, status: 'PAID' } })).toBe(1);
    expect(
      await db().notification.count({ where: { userId: seller.id, type: 'storeRenewed' } }),
    ).toBe(1);

    // Aylık fatura: iki abonelik alımı iki satır.
    const today = localDate(new Date(), 'Europe/Istanbul');
    const [year, month] = today.split('-').map(Number) as [number, number];
    const next = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`;
    const created = await h.app
      .get(InvoicesService)
      .runPeriod('TR', today.slice(0, 7), new Date(`${next}-02T12:00:00Z`));
    const invoice = await db().invoice.findUniqueOrThrow({
      where: { id: created[0]! },
      include: { lines: true },
    });
    expect(invoice.grossMinor).toBe(BigInt(GALLERY_1 * 2));
    expect(invoice.lines).toHaveLength(2);
    expect(invoice.lines[0]).toMatchObject({
      kind: 'SUBSCRIPTION',
      orderId: null,
      description: 'Mağaza aboneliği: Galeri (1 ay)',
    });

    const finance = bearer(await staffSession(h, 'finans@example.com', ['FINANCE'], ['TR']));
    const mod = bearer(await staffSession(h, 'mod@example.com', ['MODERATOR'], ['TR']));
    await http().get('/v1/admin/tr/stores/subscriptions').set(mod).expect(403);
    const list = await http().get('/v1/admin/tr/stores/subscriptions').set(finance).expect(200);
    expect(list.body).toMatchObject({
      count: 1,
      items: [{ plan: 'gallery', store: { slug: 'oto-yildiz', name: 'Oto Yıldız' } }],
    });
    const sales = await http().get('/v1/admin/tr/stores/purchases').set(finance).expect(200);
    expect(sales.body).toMatchObject({ count: 2, sum: { amountMinor: GALLERY_1 * 2 } });
    const publicId = list.body.items[0].id as string;
    await http()
      .post(`/v1/admin/tr/stores/subscriptions/${publicId}/extend`)
      .set(finance)
      .send({ days: 7, note: 'Kesinti telafisi' })
      .expect(200);
    await http()
      .post(`/v1/admin/tr/stores/subscriptions/${publicId}/cancel`)
      .set(finance)
      .send({ note: 'Sahte belge tespiti' })
      .expect(200);
    expect(
      await db().auditLog.count({
        where: {
          action: {
            in: ['finance.store_subscription_extended', 'finance.store_subscription_cancelled'],
          },
        },
      }),
    ).toBe(2);

    // İptal: sayfa kalkar, kota ücretsiz sınıra döner.
    await http().get('/v1/stores/oto-yildiz').set('Host', TR).expect(404);
    const mine = await http().get('/v1/me/store').set('Host', TR).set(seller.auth).expect(200);
    expect(mine.body.quotas).toEqual(
      expect.arrayContaining([{ category: 'vehicles', limit: 3, used: 0 }]),
    );
    expect(mine.body.subscriptions[0]).toMatchObject({ active: false, autoRenew: false });
  });
});

/**
 * Faz 8f-2 (ADR-0058): aylık doping kredisi ve çalışan hesapları. Çalışan davet koduyla katılır,
 * `X-Act-As` ile mağaza adına ilan ve mesaj yönetir; para, sipariş ve mağaza ayarı sahipte kalır.
 */
describe('mağaza kredisi ve çalışanlar', () => {
  it('davet, mağaza adına ilan ve mesaj, yetki sınırı, etkinlik, krediyle doping', async () => {
    const owner = await business('sahip@example.com', '+905321113311', 10_000_000n);
    await openStore(owner.auth);
    await subscribe(owner.auth, 'store-int-0100', { plan: 'gallery', months: 1, method: 'WALLET' });
    const employee = await withPhone(h, TR, 'calisan@example.com', '+905321113322');
    const emp = bearer(employee.accessToken);
    const asStore = { ...emp, 'X-Act-As': owner.session.user.id };

    // Üye değilken mağaza adına işlem yok.
    const denied = await http().get('/v1/me/listings').set('Host', TR).set(asStore).expect(403);
    expect(denied.body.code).toBe('profile.errors.storeMemberInvalid');

    const invite = await http()
      .post('/v1/me/store/team/invites')
      .set('Host', TR)
      .set(owner.auth)
      .expect(201);
    expect(invite.body.code).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    await http()
      .post('/v1/me/store-memberships/join')
      .set('Host', TR)
      .set(emp)
      .send({ code: invite.body.code.toLowerCase() })
      .expect(200);
    const memberships = await http()
      .get('/v1/me/store-memberships')
      .set('Host', TR)
      .set(emp)
      .expect(200);
    expect(memberships.body.items).toEqual([
      expect.objectContaining({
        owner: owner.session.user.id,
        store: { slug: 'oto-yildiz', name: 'Oto Yıldız' },
        active: true,
      }),
    ]);

    // Mağaza adına taslak: ilan sahibin, olay ve etkinlik çalışanın.
    const draft = await http()
      .post('/v1/me/listings')
      .set('Host', TR)
      .set(asStore)
      .send({ categoryId: CARS, title: 'Fiat Egea 2020' })
      .expect(201);
    const created = await db().listing.findUniqueOrThrow({ where: { id: draft.body.id } });
    expect(created.sellerId).toBe(owner.id);
    expect(
      await db().listingEvent.findFirst({ where: { listingId: draft.body.id } }),
    ).toMatchObject({ actorId: uuidOf(employee) });

    // Mağaza adına etkinleştirme (kota sahibin planından).
    const passive = await listing(owner.id, 'Renault Megane', 'PASSIVE');
    await http()
      .post(`/v1/me/listings/${passive}/activate`)
      .set('Host', TR)
      .set(asStore)
      .expect(200);

    // Alıcı yazar; çalışan mağaza adına yanıtlar.
    const active = await listing(owner.id, 'Peugeot 308');
    const buyer = await withPhone(h, TR, 'alici@example.com', '+905321113333');
    const started = await http()
      .post('/v1/conversations')
      .set('Host', TR)
      .set(bearer(buyer.accessToken))
      .send({ listingId: active, text: 'Araç hâlâ satılık mı?' })
      .expect(201);
    const inbox = await http().get('/v1/conversations').set('Host', TR).set(asStore).expect(200);
    expect(inbox.body.items.map((i: { id: string }) => i.id)).toEqual([started.body.id]);
    await http()
      .post(`/v1/conversations/${started.body.id}/messages`)
      .set('Host', TR)
      .set(asStore)
      .send({ text: 'Evet, satılık. Hafta içi görebilirsiniz.' })
      .expect(201);
    const reply = await db().message.findFirst({ where: { side: 'SELLER' } });
    expect(reply).toMatchObject({ actorId: uuidOf(employee) });
    const thread = await http()
      .get(`/v1/conversations/${started.body.id}/messages`)
      .set('Host', TR)
      .set(bearer(buyer.accessToken))
      .expect(200);
    expect(thread.body.items[0]).toMatchObject({ fromMe: false });

    // Para, abonelik, mağaza ayarı ve ekip sahipte kalır.
    for (const [method, path] of [
      ['get', '/v1/me/store'],
      ['get', '/v1/me/store/team'],
      ['get', '/v1/orders'],
      ['get', `/v1/me/listings/${active}/promotions`],
      ['post', '/v1/conversations'],
    ] as const) {
      const response = await http()[method](path).set('Host', TR).set(asStore).expect(403);
      expect(response.body.code).toBe('profile.errors.storeActionNotAllowed');
    }

    // Sahip etkinlik kaydını görür.
    const activity = await http()
      .get('/v1/me/store/team/activity')
      .set('Host', TR)
      .set(owner.auth)
      .expect(200);
    expect(activity.body.items.map((i: { action: string }) => i.action)).toEqual([
      'message.sent',
      'listing.activated',
      'listing.created',
    ]);
    expect(activity.body.items[0]).toMatchObject({
      actor: { id: employee.user.id },
      target: started.body.id,
    });

    // Aylık kredi: doping krediyle; defter ve fatura dışı.
    const options = await http()
      .get(`/v1/me/listings/${active}/promotions`)
      .set('Host', TR)
      .set(owner.auth)
      .expect(200);
    const credit = plans.find((p) => p.code === 'gallery')!.monthlyCreditMinor;
    expect(options.body.credit.available).toEqual({ amountMinor: credit, currency: 'TRY' });
    const revenueBefore = await ledger.balance(db(), account.promotionRevenue);
    const bought = await http()
      .post(`/v1/me/listings/${active}/promotions`)
      .set('Host', TR)
      .set(owner.auth)
      .set('Idempotency-Key', 'promo-int-credit-1')
      .send({ items: [{ kind: 'URGENT', days: 7 }], method: 'CREDIT' })
      .expect(200);
    expect(bought.body.purchase).toMatchObject({ status: 'PAID', method: 'CREDIT' });
    expect(await ledger.balance(db(), account.promotionRevenue)).toBe(revenueBefore);
    expect(await db().listingPromotion.count({ where: { listingId: active } })).toBe(1);

    // Çıkarılan çalışan mağaza adına işlem yapamaz.
    await http()
      .delete(`/v1/me/store/team/members/${employee.user.id}`)
      .set('Host', TR)
      .set(owner.auth)
      .expect(204);
    await http().get('/v1/me/listings').set('Host', TR).set(asStore).expect(403);
  });
});
