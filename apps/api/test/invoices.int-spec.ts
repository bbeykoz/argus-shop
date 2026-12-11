import { randomUUID } from 'node:crypto';
import { decodeId, type Market } from '@argus/types';
import request from 'supertest';
import { InvoicesService } from '../src/invoices/invoices.service.js';
import { account, ledger } from '../src/ledger/ledger.js';
import { localDate } from '../src/orders/deadlines.js';
import { staffSession, withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 8d (ADR-0055): satıcıya aylık toplu komisyon faturası. Dönem işi defterden satırları
 * hesaplar ve kesintisiz numara verir; kesim işi PDF'i üretir, e-fatura sağlayıcısına gönderir,
 * özel depoya yazar ve satıcıya bildirir. Satıcı kendi faturasını, finans görevlisi tümünü görür.
 */
const TR = 'tr.localhost';
const BG = 'bg.localhost';
let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const db = (market: Market) => h.databases.db(market);
const invoices = () => h.app.get(InvoicesService);

beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

/** Defter değiştirilemez: satış bu ay yazılır, dönem "gelecek ay"ın saatiyle kapatılır. */
function months(timeZone: string) {
  const today = localDate(new Date(), timeZone);
  const [year, month] = today.split('-').map(Number) as [number, number];
  const next = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`;
  const previous = month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`;
  return {
    current: today.slice(0, 7),
    previous,
    later: new Date(`${next}-02T12:00:00Z`),
    year: next.slice(0, 4),
  };
}

async function sale(market: Market, sellerId: string, key: string, commission: bigint) {
  const currency = market === 'TR' ? 'TRY' : 'EUR';
  const item = 100_000n;
  const order = await db(market).order.create({
    data: {
      listingId: randomUUID(),
      listingTitle: `Ürün ${key}`,
      sellerId,
      buyerId: randomUUID(),
      fulfillment: 'SHIPPING',
      status: 'COMPLETED',
      currency,
      itemMinor: item,
      shippingMinor: 0n,
      buyerTotalMinor: item,
      sellerCommissionMinor: commission,
      sellerNetMinor: item - commission,
      paymentDeadline: new Date(),
      paidAt: new Date(),
      completedAt: new Date(),
    },
  });
  await ledger.post(db(market), {
    kind: 'order.paid',
    idempotencyKey: `${key}:paid`,
    currency,
    orderId: order.id,
    lines: [
      { account: account.buyerPayments, amountMinor: -item },
      { account: account.escrow, amountMinor: item },
    ],
  });
  await ledger.post(db(market), {
    kind: 'order.released',
    idempotencyKey: `${key}:released`,
    currency,
    orderId: order.id,
    lines: [
      { account: account.escrow, amountMinor: -item },
      { account: account.sellerAvailable(sellerId), amountMinor: item - commission },
      { account: account.commission, amountMinor: commission },
    ],
  });
}

async function verifiedSeller(host: string, email: string, phone: string, identity: object) {
  const session = await withPhone(h, host, email, phone);
  await http()
    .post('/v1/me/kyc/identity')
    .set({ Host: host, ...bearer(session.accessToken) })
    .send(identity)
    .expect(200);
  return session;
}

const sellerId = (session: Session) => decodeId(session.user.id)!.uuid;

describe('komisyon faturaları', () => {
  it('aylık fatura: numara, PDF, bildirim; satıcı ve finans görünümleri; iptal', async () => {
    const { current, previous, later, year } = months('Europe/Istanbul');
    const ayse = await verifiedSeller(TR, 'ayse@example.com', '+905321234567', {
      nationalId: '10000000146',
      firstName: 'Ayşe',
      lastName: 'Yılmaz',
      birthDate: '1990-01-15',
    });
    const mehmet = await withPhone(h, TR, 'mehmet@example.com', '+905321234568');
    await sale('TR', sellerId(ayse), 's1', 12_000n);
    await sale('TR', sellerId(ayse), 's2', 6_000n);
    await sale('TR', sellerId(mehmet), 's3', 3_000n);

    const finance = bearer(await staffSession(h, 'finans@example.com', ['FINANCE'], ['TR']));
    const mod = bearer(await staffSession(h, 'mod@example.com', ['MODERATOR'], ['TR']));
    await http().get('/v1/admin/tr/invoices').set(mod).expect(403);
    await http().get('/v1/admin/bg/invoices').set(finance).expect(403);

    // Kapanmamış ay faturalanmaz; geçen ayda satış yok.
    await http()
      .post('/v1/admin/tr/invoices/run')
      .set(finance)
      .send({ period: current })
      .expect(422)
      .expect((res) => expect(res.body.code).toBe('payment.errors.invoicePeriod'));
    await http()
      .post('/v1/admin/tr/invoices/run')
      .set(finance)
      .send({ period: previous })
      .expect(202, { created: 0 });

    // Aylık iş (ayın 1'i): bu ay kapanınca.
    const ids = await invoices().runPeriod('TR', current, later);
    expect(ids).toHaveLength(2);
    expect(await invoices().runPeriod('TR', current, later)).toEqual([]);
    const rows = await db('TR').invoice.findMany({
      orderBy: { number: 'asc' },
      include: { lines: true },
    });
    expect(rows.map((r) => r.number)).toEqual([`ARG${year}000000001`, `ARG${year}000000002`]);
    const mine = rows.find((r) => r.userId === sellerId(ayse))!;
    expect(mine).toMatchObject({
      status: 'PENDING',
      period: current,
      currency: 'TRY',
      grossMinor: 18_000n,
      netMinor: 15_000n,
      vatMinor: 3_000n,
      recipientBusiness: false,
    });
    expect(mine.recipientNameEnc).not.toContain('Ayşe');
    expect(mine.lines).toHaveLength(2);

    for (const id of ids) await invoices().issue('TR', id);
    const key = `invoices/tr/${current.slice(0, 4)}/${mine.number}.pdf`;
    const pdf = h.storage.binaries.get(key)!;
    expect(Buffer.from(pdf).toString('latin1', 0, 5)).toBe('%PDF-');
    expect(Buffer.from(pdf).toString('latin1')).toContain('NotoSans');

    const notified = await db('TR').notification.findFirst({
      where: { userId: sellerId(ayse), type: 'invoiceIssued' },
    });
    expect(notified?.data).toMatchObject({
      number: mine.number,
      amount: { amountMinor: 18_000, currency: 'TRY' },
    });

    // Satıcı yalnızca kendi faturasını görür ve indirir.
    const auth = bearer(ayse.accessToken);
    const list = await http().get('/v1/me/invoices').set(auth).expect(200);
    expect(list.body).toMatchObject({
      hasMore: false,
      items: [
        {
          number: mine.number,
          status: 'ISSUED',
          period: current,
          gross: { amountMinor: 18_000, currency: 'TRY' },
        },
      ],
    });
    const publicId = list.body.items[0].id as string;
    const download = await http()
      .post(`/v1/me/invoices/${publicId}/download`)
      .set(auth)
      .expect(200);
    expect(download.body.url).toBe(`http://storage.test/${key}?expires=300`);
    await http()
      .post(`/v1/me/invoices/${publicId}/download`)
      .set(bearer(mehmet.accessToken))
      .expect(404);

    // Finans: liste, indirme ve iptal denetlenir.
    const admin = await http()
      .get('/v1/admin/tr/invoices')
      .query({ status: 'ISSUED', period: current })
      .set(finance)
      .expect(200);
    expect(admin.body.items).toHaveLength(2);
    expect(admin.body.items.find((i: { id: string }) => i.id === publicId)).toMatchObject({
      recipientName: 'Ayşe Yılmaz',
      business: false,
    });
    await http().post(`/v1/admin/tr/invoices/${publicId}/download`).set(finance).expect(200);
    await http()
      .post(`/v1/admin/tr/invoices/${publicId}/retry`)
      .set(finance)
      .expect(409)
      .expect((res) => expect(res.body.code).toBe('payment.errors.invoiceNotRetryable'));
    await http()
      .post(`/v1/admin/tr/invoices/${publicId}/cancel`)
      .set(finance)
      .send({ note: 'kısa' })
      .expect(400);
    await http()
      .post(`/v1/admin/tr/invoices/${publicId}/cancel`)
      .set(finance)
      .send({ note: 'Satıcı unvanı yanlış yazıldı.' })
      .expect(200, { status: 'CANCELLED' });
    await http()
      .post(`/v1/admin/tr/invoices/${publicId}/cancel`)
      .set(finance)
      .send({ note: 'Satıcı unvanı yanlış yazıldı.' })
      .expect(409);
    // İptal edilen fatura satıcıda kalır, numara boşa düşmez.
    const after = await http().get('/v1/me/invoices').set(auth).expect(200);
    expect(after.body.items[0]).toMatchObject({ number: mine.number, status: 'CANCELLED' });

    const audits = await db('TR').auditLog.findMany({
      where: { action: { startsWith: 'finance.invoice' } },
      orderBy: { createdAt: 'asc' },
    });
    expect(audits.map((a) => a.action)).toEqual([
      'finance.invoices_run',
      'finance.invoice_downloaded',
      'finance.invoice_cancelled',
    ]);
  });

  it('BG: 10 haneli numara, avro, Bulgarca belge', async () => {
    const { current, later } = months('Europe/Sofia');
    const ivan = await verifiedSeller(BG, 'ivan@example.bg', '+359881234567', {
      nationalId: '9001151230',
      firstName: 'Иван',
      lastName: 'Петров',
      birthDate: '1990-01-15',
    });
    await sale('BG', sellerId(ivan), 'b1', 5_000n);
    const [id] = await invoices().runPeriod('BG', current, later);
    expect(await invoices().issue('BG', id!)).toBe('ISSUED');
    const invoice = await db('BG').invoice.findUniqueOrThrow({ where: { id: id! } });
    expect(invoice).toMatchObject({
      number: '0000000001',
      currency: 'EUR',
      locale: 'bg',
      grossMinor: 5_000n,
      status: 'ISSUED',
      providerRef: 'dev-bg-0000000001',
    });
  });
});
