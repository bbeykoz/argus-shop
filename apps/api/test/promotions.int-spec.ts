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
import { staffSession, withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 8e (ADR-0056): doping ve vitrin. Satıcı ilanına ürün ve süre seçer; kartla (emanetsiz,
 * kuruluş sayfası ve imzalı bildirim) veya cüzdan bakiyesinden öder. Gelir deftere yazılır,
 * dopingler arama dizinine ve karta yansır, alım aylık faturaya satır olarak girer.
 */
const TR = 'tr.localhost';
const CARS = stableId('category:vehicles.cars');
const prices = getMarketConfig('TR').promotions.products;
const TOP_7 = prices.TOP![0]!.priceMinor;
const URGENT_7 = prices.URGENT![0]!.priceMinor;
const SHOWCASE_7 = prices.SHOWCASE![0]!.priceMinor;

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

async function listing(sellerId: string, title: string) {
  const row = await db().listing.create({
    data: {
      sellerId,
      categoryId: CARS,
      title,
      description: 'Açıklama metni en az birkaç kelime içerir.',
      originalLocale: 'tr',
      currency: 'TRY',
      priceMinor: 50_000_000n,
      status: 'ACTIVE',
      publishedAt: new Date(),
      attributes: {},
    },
  });
  return row.id;
}

const buy = (
  token: string,
  listingId: string,
  key: string,
  body: { items: { kind: string; days: number }[]; method: 'CARD' | 'WALLET' },
  status = 200,
) =>
  http()
    .post(`/v1/me/listings/${listingId}/promotions`)
    .set('Host', TR)
    .set(bearer(token))
    .set('Idempotency-Key', key)
    .send(body)
    .expect(status)
    .then((response) => response.body);

describe('doping ve vitrin', () => {
  it('kartla ödeme: oturum, bildirimle kesinleşme, defter, arama bandı ve kart', async () => {
    const seller = await withPhone(h, TR, 'satici@example.com', '+905321112233');
    const id = await listing(uuidOf(seller), 'Renault Clio öne çıkan');
    await listing(uuidOf(seller), 'Renault Clio sıradan');

    const options = await http()
      .get(`/v1/me/listings/${id}/promotions`)
      .set('Host', TR)
      .set(bearer(seller.accessToken))
      .expect(200);
    expect(options.body).toMatchObject({ purchasable: true, wallet: { amountMinor: 0 } });
    expect(options.body.products.map((p: { kind: string }) => p.kind)).toEqual([
      'SHOWCASE',
      'TOP',
      'URGENT',
      'BOLD',
      'FRAME',
    ]);

    const started = await buy(seller.accessToken, id, 'promo-int-0001', {
      items: [
        { kind: 'TOP', days: 7 },
        { kind: 'URGENT', days: 7 },
      ],
      method: 'CARD',
    });
    expect(started.purchase).toMatchObject({
      status: 'PENDING',
      amount: { amountMinor: TOP_7 + URGENT_7 },
    });
    const session = (started.redirectUrl as string).split('/').at(-1)!;
    const page = await http().get(`/v1/dev/payments/${session}`).expect(200);
    expect(page.body).toMatchObject({
      purpose: 'promotion',
      status: 'PENDING',
      listingTitle: 'Renault Clio öne çıkan',
      listingId: id,
      orderId: null,
    });
    const done = await http()
      .post(`/v1/dev/payments/${session}/complete`)
      .send({ outcome: 'success' })
      .expect(200);
    expect(done.body).toEqual({ status: 'SUCCEEDED' });

    const purchase = await db().promotionPurchase.findFirstOrThrow();
    expect(purchase).toMatchObject({ status: 'PAID', method: 'CARD' });
    expect(await db().listingPromotion.count({ where: { listingId: id } })).toBe(2);
    expect(await ledger.balance(db(), account.promotionRevenue)).toBe(BigInt(TOP_7 + URGENT_7));
    expect(await ledger.trialBalance(db())).toBe(0n);

    await sync();
    const result = await http().get('/v1/search').query({ q: 'clio' }).set('Host', TR).expect(200);
    expect(result.body.promoted.map((c: { id: string }) => c.id)).toEqual([id]);
    expect(result.body.promoted[0].highlights).toEqual({
      urgent: true,
      bold: false,
      frame: false,
    });
    expect(result.body.items).toHaveLength(2);
    const second = await http()
      .get('/v1/search')
      .query({ q: 'clio', page: 2 })
      .set('Host', TR)
      .expect(200);
    expect(second.body.promoted).toEqual([]);
    const showcase = await http().get('/v1/search/showcase').set('Host', TR).expect(200);
    expect(showcase.body.items).toEqual([]);

    // Satıcının ilan listesindeki ve benzer ilanlardaki kart da (veritabanından) acil.
    const similar = await http().get(`/v1/listings/${id}/similar`).set('Host', TR).expect(200);
    expect(similar.body).toEqual([
      expect.objectContaining({ highlights: { urgent: false, bold: false, frame: false } }),
    ]);
    const profile = await http()
      .get(`/v1/users/${seller.user.id}/listings`)
      .set('Host', TR)
      .expect(200);
    const promotedCard = profile.body.items.find((c: { id: string }) => c.id === id);
    expect(promotedCard.highlights.urgent).toBe(true);
  });

  it('cüzdanla ödeme, vitrin, yetersiz bakiye, yayında olmayan ilan, aylık fatura, finans ekranı', async () => {
    const seller = await withPhone(h, TR, 'cuzdan@example.com', '+905321112244');
    const sellerId = uuidOf(seller);
    const id = await listing(sellerId, 'Kırmızı bisiklet');
    await db().subMerchant.create({
      data: { userId: sellerId, provider: 'dev', providerRef: 'dev-sm-x', status: 'ACTIVE' },
    });
    await ledger.post(db(), {
      kind: 'test_credit',
      idempotencyKey: 'test:promo-credit',
      currency: 'TRY',
      lines: [
        { account: account.escrow, amountMinor: -50_000n },
        { account: account.sellerAvailable(sellerId), amountMinor: 50_000n },
      ],
    });

    const paid = await buy(seller.accessToken, id, 'promo-int-0010', {
      items: [{ kind: 'SHOWCASE', days: 7 }],
      method: 'WALLET',
    });
    expect(paid).toMatchObject({ redirectUrl: null, purchase: { status: 'PAID' } });
    expect(await ledger.balance(db(), account.sellerAvailable(sellerId))).toBe(
      50_000n - BigInt(SHOWCASE_7),
    );
    await sync();
    const showcase = await http().get('/v1/search/showcase').set('Host', TR).expect(200);
    expect(showcase.body.items.map((c: { id: string }) => c.id)).toEqual([id]);

    const short = await buy(
      seller.accessToken,
      id,
      'promo-int-0011',
      { items: [{ kind: 'TOP', days: 30 }], method: 'WALLET' },
      409,
    );
    expect(short.code).toBe('payment.errors.insufficientBalance');

    await db().listing.update({ where: { id }, data: { status: 'PASSIVE' } });
    const passive = await buy(
      seller.accessToken,
      id,
      'promo-int-0012',
      { items: [{ kind: 'BOLD', days: 7 }], method: 'CARD' },
      409,
    );
    expect(passive.code).toBe('listing.errors.promotionNotActive');

    // Aylık fatura: dönem "gelecek ay"ın saatiyle kapatılır (defter değiştirilemez).
    const today = localDate(new Date(), 'Europe/Istanbul');
    const [year, month] = today.split('-').map(Number) as [number, number];
    const next = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`;
    const created = await h.app
      .get(InvoicesService)
      .runPeriod('TR', today.slice(0, 7), new Date(`${next}-02T12:00:00Z`));
    expect(created).toHaveLength(1);
    const invoice = await db().invoice.findUniqueOrThrow({
      where: { id: created[0]! },
      include: { lines: true },
    });
    expect(invoice).toMatchObject({ userId: sellerId, grossMinor: BigInt(SHOWCASE_7) });
    expect(invoice.lines).toEqual([
      expect.objectContaining({
        kind: 'PROMOTION',
        orderId: null,
        purchaseId: (await db().promotionPurchase.findFirstOrThrow()).id,
        description: 'Vitrin (7 gün) – Kırmızı bisiklet',
      }),
    ]);

    const finance = bearer(await staffSession(h, 'finans@example.com', ['FINANCE'], ['TR']));
    const mod = bearer(await staffSession(h, 'mod@example.com', ['MODERATOR'], ['TR']));
    const list = await http().get('/v1/admin/tr/promotions').set(finance).expect(200);
    expect(list.body).toMatchObject({ count: 1, sum: { amountMinor: SHOWCASE_7 } });
    await http().get('/v1/admin/tr/promotions').set(mod).expect(403);
  });
});
