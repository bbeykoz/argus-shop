import { randomUUID } from 'node:crypto';
import { decodeId, type Market } from '@argus/types';
import { strFromU8, unzipSync } from 'fflate';
import request from 'supertest';
import { FinanceReportsService } from '../src/finance-reports/finance-reports.service.js';
import { excelDay } from '../src/finance-reports/xlsx.js';
import { account, ledger } from '../src/ledger/ledger.js';
import { localDate } from '../src/orders/deadlines.js';
import { staffSession, withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 8c (ADR-0054): finans raporları (komisyon, DAC7) gerçek veritabanından kuyruğa alınır,
 * xlsx olarak depoya yazılır ve kısa ömürlü bağlantıyla indirilir; istek ve indirme denetlenir.
 * BG'de DAC7 eşiğine yaklaşan satıcı vergi bilgisi formunu doldurmadan para çekemez.
 */
const TR = 'tr.localhost';
const BG = 'bg.localhost';
let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const db = (market: Market) => h.databases.db(market);

beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

interface Sale {
  readonly market: Market;
  readonly sellerId: string;
  readonly key: string;
  readonly itemMinor: bigint;
  readonly commissionMinor: bigint;
}

/** Tamamlanmış sipariş ve satıcıya aktarım kadar defter hareketi. */
async function completedSale(sale: Sale): Promise<void> {
  const currency = sale.market === 'TR' ? 'TRY' : 'EUR';
  const net = sale.itemMinor - sale.commissionMinor;
  const order = await db(sale.market).order.create({
    data: {
      listingId: randomUUID(),
      listingTitle: 'Test ilanı',
      sellerId: sale.sellerId,
      buyerId: randomUUID(),
      fulfillment: 'SHIPPING',
      status: 'COMPLETED',
      currency,
      itemMinor: sale.itemMinor,
      shippingMinor: 0n,
      buyerTotalMinor: sale.itemMinor,
      sellerCommissionMinor: sale.commissionMinor,
      sellerNetMinor: net,
      paymentDeadline: new Date(),
      paidAt: new Date(),
      completedAt: new Date(),
    },
  });
  await ledger.post(db(sale.market), {
    kind: 'order.paid',
    idempotencyKey: `${sale.key}:paid`,
    currency,
    orderId: order.id,
    lines: [
      { account: account.buyerPayments, amountMinor: -sale.itemMinor },
      { account: account.escrow, amountMinor: sale.itemMinor },
    ],
  });
  await ledger.post(db(sale.market), {
    kind: 'order.released',
    idempotencyKey: `${sale.key}:released`,
    currency,
    orderId: order.id,
    lines: [
      { account: account.escrow, amountMinor: -sale.itemMinor },
      { account: account.sellerAvailable(sale.sellerId), amountMinor: net },
      { account: account.commission, amountMinor: sale.commissionMinor },
    ],
  });
}

/** Rapor işini kuyruk yerine doğrudan çalıştırır (testte işçi kapalı). */
async function processAll(market: Market): Promise<void> {
  const reports = h.app.get(FinanceReportsService);
  const pending = await db(market).reportExport.findMany({ where: { status: 'PENDING' } });
  for (const row of pending) await reports.process(market, row.id);
}

/** Depodaki xlsx dosyasından bir sayfanın XML metni. */
function sheetXml(key: string, index: number): string {
  const file = h.storage.binaries.get(key);
  if (!file) throw new Error(`dosya yok: ${key}`);
  return strFromU8(unzipSync(file)[`xl/worksheets/sheet${index}.xml`]!);
}

describe('finans raporları', () => {
  it('komisyon raporu defterden üretilir; istek ve indirme denetlenir; diğer roller 403', async () => {
    const owner = await withPhone(h, TR, 'satici@example.com', '+905321234567');
    const sellerId = decodeId(owner.user.id)!.uuid;
    await completedSale({
      market: 'TR',
      sellerId,
      key: 'sale-1',
      itemMinor: 300_000n,
      commissionMinor: 12_000n,
    });
    const finance = bearer(await staffSession(h, 'finans@example.com', ['FINANCE'], ['TR']));
    const mod = bearer(await staffSession(h, 'mod@example.com', ['MODERATOR'], ['TR']));

    await http().get('/v1/admin/tr/finance-reports').set(mod).expect(403);
    await http().get('/v1/admin/bg/finance-reports').set(finance).expect(403);

    const today = localDate(new Date(), 'Europe/Istanbul');
    const body = { kind: 'COMMISSION', from: today, to: today, locale: 'tr' };
    const created = await http()
      .post('/v1/admin/tr/finance-reports')
      .set(finance)
      .send(body)
      .expect(202);
    expect(created.body).toMatchObject({ kind: 'COMMISSION', status: 'PENDING', from: today });
    // Aynı dönem için bekleyen istek tekrar oluşturulmaz.
    const again = await http()
      .post('/v1/admin/tr/finance-reports')
      .set(finance)
      .send(body)
      .expect(202);
    expect(again.body.id).toBe(created.body.id);

    await http()
      .post(`/v1/admin/tr/finance-reports/${created.body.id}/download`)
      .set(finance)
      .expect(409)
      .expect((res) => expect(res.body.code).toBe('payment.errors.reportNotReady'));

    // TR'de DAC7 yok.
    await http()
      .post('/v1/admin/tr/finance-reports')
      .set(finance)
      .send({ kind: 'DAC7', year: 2026, locale: 'tr' })
      .expect(422)
      .expect((res) => expect(res.body.code).toBe('payment.errors.reportUnavailable'));

    await processAll('TR');
    const list = await http().get('/v1/admin/tr/finance-reports').set(finance).expect(200);
    expect(list.body).toMatchObject({
      hasMore: false,
      kinds: ['COMMISSION', 'SETTLEMENT', 'ADS'],
      items: [{ id: created.body.id, status: 'DONE', rowCount: 1 }],
    });

    const download = await http()
      .post(`/v1/admin/tr/finance-reports/${created.body.id}/download`)
      .set(finance)
      .expect(200);
    const key = `reports/tr/${decodeId(created.body.id)!.uuid}.xlsx`;
    expect(download.body.url).toBe(`http://storage.test/${key}?expires=300`);
    // KDV dahil 120,00 ₺ komisyon: net 100,00 + KDV 20,00.
    const detail = sheetXml(key, 2);
    expect(detail).toContain('<v>120</v>');
    expect(detail).toContain('<v>100</v>');
    expect(detail).toContain('<v>20</v>');

    const audits = await db('TR').auditLog.findMany({
      where: { action: { startsWith: 'finance.report' } },
      orderBy: { createdAt: 'asc' },
    });
    expect(audits.map((a) => a.action)).toEqual([
      'finance.report_requested',
      'finance.report_downloaded',
    ]);
  });
});

describe('DAC7 ve vergi bilgisi formu (BG)', () => {
  async function bgSeller(): Promise<Session> {
    const session = await withPhone(h, BG, 'ivan@example.bg', '+359881234567');
    const auth = { Host: BG, ...bearer(session.accessToken) };
    await http()
      .post('/v1/me/kyc/identity')
      .set(auth)
      .send({
        nationalId: '9001151230',
        firstName: 'Иван',
        lastName: 'Петров',
        birthDate: '1990-01-15',
      })
      .expect(200);
    await http()
      .post('/v1/me/bank-accounts')
      .set(auth)
      .send({ iban: 'BG80BNBG96611020345678', holderName: 'IVAN PETROV' })
      .expect(201);
    await http().post('/v1/me/seller-account').set(auth).expect(200);
    return session;
  }

  it('eşiği aşan satıcı formu doldurmadan çekim yapamaz; DAC7 dosyası çözülmüş verilerle', async () => {
    const owner = await bgSeller();
    const auth = { Host: BG, ...bearer(owner.accessToken) };
    const sellerId = decodeId(owner.user.id)!.uuid;
    await completedSale({
      market: 'BG',
      sellerId,
      key: 'bg-sale-1',
      itemMinor: 250_000n,
      commissionMinor: 10_000n,
    });

    const state = await http().get('/v1/me/tax-info').set(auth).expect(200);
    expect(state.body).toMatchObject({
      applies: true,
      required: true,
      completed: false,
      // Doğum tarihi EGN'den çıkarılır; formda sorulmaz.
      needsBirthDate: false,
      birthDate: '1990-01-15',
      address: null,
    });

    const withdraw = (key: string) =>
      http()
        .post('/v1/me/withdrawals')
        .set(auth)
        .set('Idempotency-Key', key)
        .send({ amountMinor: 100_000 });
    await withdraw('bg-withdraw-1')
      .expect(409)
      .expect((res) => expect(res.body.code).toBe('payment.errors.taxInfoRequired'));

    await http()
      .put('/v1/me/tax-info')
      .set(auth)
      .send({ line: 'ул. Витоша 1', city: 'София', postalCode: '1000', country: 'XX' })
      .expect(400);
    await http()
      .put('/v1/me/tax-info')
      .set(auth)
      .send({ line: 'ул. Витоша 1', city: 'София', postalCode: '1000', country: 'BG' })
      .expect(200);
    expect(await http().get('/v1/me/tax-info').set(auth).expect(200)).toMatchObject({
      body: { completed: true, address: { city: 'София', country: 'BG' } },
    });
    // Adres veritabanında şifreli.
    const stored = await db('BG').sellerTaxInfo.findUniqueOrThrow({ where: { userId: sellerId } });
    expect(stored.addressEnc).not.toContain('Витоша');

    await withdraw('bg-withdraw-2').expect(201);

    const finance = bearer(await staffSession(h, 'finance@example.bg', ['FINANCE'], ['BG']));
    const year = Number(localDate(new Date(), 'Europe/Sofia').slice(0, 4));
    const created = await http()
      .post('/v1/admin/bg/finance-reports')
      .set(finance)
      .send({ kind: 'DAC7', year, locale: 'bg' })
      .expect(202);
    expect(created.body).toMatchObject({ from: `${year}-01-01`, to: `${year}-12-31` });
    await processAll('BG');
    const key = `reports/bg/${decodeId(created.body.id)!.uuid}.xlsx`;
    const sheet = sheetXml(key, 1);
    expect(sheet).toContain('9001151230');
    expect(sheet).toContain('BG80BNBG96611020345678');
    expect(sheet).toContain(`<v>${excelDay('1990-01-15')}</v>`);
    expect(sheet).toContain('София');
    // Bedel 2.500,00 €, komisyon 100,00 €.
    expect(sheet).toContain('<v>2500</v>');
    expect(sheet).toContain('<v>100</v>');
  });

  it('eşiğin altındaki satıcıdan form istenmez', async () => {
    const owner = await bgSeller();
    const auth = { Host: BG, ...bearer(owner.accessToken) };
    expect((await http().get('/v1/me/tax-info').set(auth).expect(200)).body).toMatchObject({
      applies: true,
      required: false,
      completed: false,
    });
    const tr = await withPhone(h, TR, 'ayse@example.com', '+905321234567');
    expect(
      (await http().get('/v1/me/tax-info').set(bearer(tr.accessToken)).expect(200)).body,
    ).toMatchObject({ applies: false, required: false });
  });
});
