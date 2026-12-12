import { describe, expect, it, vi } from 'vitest';
import { rejection } from '../../test/kyc-helpers.js';
import type { AuthUser } from '../auth/auth.types.js';
import { InvoicesService, INVOICE_PAGE_SIZE, periodLabel } from './invoices.service.js';

const SELLER = '0193a5b2-7c1e-7f00-8a00-000000000001';
const OTHER = '0193a5b2-7c1e-7f00-8a00-000000000003';
const STAFF = '0193a5b2-7c1e-7f00-8a00-000000000002';
const INV = '0193a5b2-7c1e-7f00-8a00-000000000009';
const ORDER = '0193a5b2-7c1e-7f00-8a00-000000000010';
const NOW = new Date('2027-02-01T01:00:00Z');
const META = { ip: '127.0.0.1', userAgent: 'vitest' };
const staff = { userId: STAFF, market: 'TR' } as AuthUser;
const seller = { userId: SELLER, market: 'TR' } as AuthUser;

const invoice = (over: Record<string, unknown> = {}) => ({
  id: INV,
  number: 'ARG2027000000001',
  userId: SELLER,
  period: '2027-01',
  status: 'PENDING',
  currency: 'TRY',
  vatRateBps: 2_000,
  netMinor: 10_000n,
  vatMinor: 2_000n,
  grossMinor: 12_000n,
  locale: 'tr',
  recipientBusiness: false,
  recipientNameEnc: 'enc:Ayşe Yılmaz',
  recipientTaxIdEnc: 'enc:10000000146',
  recipientTaxOffice: null,
  recipientVatNumber: null,
  recipientAddressEnc: null,
  providerRef: null,
  fileKey: null,
  error: null,
  issuedAt: null,
  cancelledAt: null,
  cancelledById: null,
  cancelNote: null,
  createdAt: NOW,
  updatedAt: NOW,
  lines: [
    {
      id: 'l1',
      invoiceId: INV,
      kind: 'COMMISSION',
      orderId: ORDER,
      purchaseId: null,
      description: 'Yeşil kazak',
      day: new Date('2027-01-05T00:00:00Z'),
      netMinor: 10_000n,
      vatMinor: 2_000n,
      grossMinor: 12_000n,
    },
  ],
  ...over,
});

const commissionRow = (sellerId: string, orderId = ORDER) => ({
  orderId,
  sellerId,
  listingTitle: 'Yeşil kazak',
  day: '2027-01-05',
  commission: 12_000n,
  buyerServiceFeeMinor: 0n,
  sellerCommissionMinor: 12_000n,
});

function setup(
  options: {
    users?: Record<string, unknown>;
    rows?: unknown[];
    purchases?: unknown[];
    subscriptions?: unknown[];
  } = {},
) {
  const store = { current: invoice() as Record<string, unknown> };
  const db = {
    $queryRaw: vi.fn(async (..._args: unknown[]) => options.rows ?? []),
    promotionPurchase: {
      findMany: vi.fn(async (..._args: unknown[]) => options.purchases ?? []),
    },
    storePurchase: {
      findMany: vi.fn(async (..._args: unknown[]) => options.subscriptions ?? []),
    },
    invoice: {
      findMany: vi.fn(async (..._args: unknown[]) => [] as unknown[]),
      findUnique: vi.fn(async (..._args: unknown[]) => store.current as unknown),
      create: vi.fn(async (_args: { data: Record<string, unknown> }) => ({ id: INV })),
      updateMany: vi.fn(async (..._args: unknown[]) => ({ count: 1 })),
    },
    invoiceSequence: {
      upsert: vi.fn(async (..._args: unknown[]) => ({ key: '2027', last: 1 })),
    },
    user: {
      findUnique: vi.fn(
        async (args: { where: { id: string } }) => options.users?.[args.where.id] ?? null,
      ),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };
  const storage = {
    put: vi.fn(async (..._args: unknown[]) => undefined),
    createDownload: vi.fn(async (..._args: unknown[]) => 'https://s3.example/invoice'),
  };
  const provider = {
    name: 'dev',
    issue: vi.fn(async (..._args: unknown[]) => ({ ref: 'ref-1' })),
    cancel: vi.fn(async (..._args: unknown[]) => undefined),
  };
  const audit = { record: vi.fn(async (..._args: unknown[]) => undefined) };
  const notifications = { notifySafely: vi.fn(async (..._args: unknown[]) => undefined) };
  const pii = {
    encrypt: (_m: string, v: string) => `enc:${v}`,
    decrypt: (_m: string, v: string) => v.replace(/^enc:/, ''),
  };
  const service = new InvoicesService(
    { db: () => db } as never,
    storage as never,
    { for: () => provider } as never,
    pii as never,
    audit as never,
    notifications as never,
  );
  return { service, db, store, storage, provider, audit, notifications };
}

const individual = {
  legalNameEnc: 'enc:Ayşe Yılmaz',
  nationalIdEnc: 'enc:10000000146',
  profile: { displayName: 'ayse' },
  business: null,
  taxInfo: null,
};
const business = {
  legalNameEnc: 'enc:Mehmet Kaya',
  nationalIdEnc: 'enc:10000000078',
  profile: { displayName: 'mağaza' },
  business: {
    status: 'APPROVED',
    legalName: 'Kaya Ticaret Ltd. Şti.',
    taxIdEnc: 'enc:1234567890',
    taxOffice: 'Kadıköy',
    vatNumber: null,
    addressLine: 'Moda Cd. 1',
    district: 'Kadıköy',
    postalCode: '34710',
    city: 'İstanbul',
  },
  taxInfo: null,
};

describe('aylık fatura dönemi', () => {
  it('kapanmamış veya geçersiz dönem reddedilir', async () => {
    const { service } = setup();
    expect((await rejection(service.runPeriod('TR', '2027-02', NOW))).key).toBe(
      'payment.errors.invoicePeriod',
    );
    expect((await rejection(service.runPeriod('TR', '2027-13', NOW))).key).toBe(
      'payment.errors.invoicePeriod',
    );
  });

  it('satıcı başına fatura: numara, toplamlar, alıcı bilgileri; faturası olan atlanır', async () => {
    const { service, db } = setup({
      rows: [commissionRow(SELLER), commissionRow(OTHER, 'o2'), commissionRow('ghost', 'o3')],
      users: { [SELLER]: individual, [OTHER]: business },
    });
    db.invoice.findMany.mockResolvedValueOnce([]);
    const created = await service.runPeriod('TR', '2027-01', NOW);
    expect(created).toEqual([INV, INV]);
    const first = db.invoice.create.mock.calls[0]![0].data;
    expect(first).toMatchObject({
      number: 'ARG2027000000001',
      userId: SELLER,
      period: '2027-01',
      currency: 'TRY',
      vatRateBps: 2_000,
      grossMinor: 12_000n,
      netMinor: 10_000n,
      vatMinor: 2_000n,
      locale: 'tr',
      recipientBusiness: false,
      recipientNameEnc: 'enc:Ayşe Yılmaz',
      recipientTaxIdEnc: 'enc:10000000146',
      recipientAddressEnc: null,
      lines: {
        create: [
          {
            orderId: ORDER,
            description: 'Yeşil kazak',
            day: new Date('2027-01-05T00:00:00Z'),
            netMinor: 10_000n,
            vatMinor: 2_000n,
            grossMinor: 12_000n,
          },
        ],
      },
    });
    expect(db.invoice.create.mock.calls[1]![0].data).toMatchObject({
      userId: OTHER,
      recipientBusiness: true,
      recipientNameEnc: 'enc:Kaya Ticaret Ltd. Şti.',
      recipientTaxIdEnc: 'enc:1234567890',
      recipientTaxOffice: 'Kadıköy',
      recipientAddressEnc: 'enc:Moda Cd. 1, Kadıköy, 34710 İstanbul',
    });

    // İkinci çalıştırma: satıcının o dönem faturası var.
    db.invoice.findMany.mockResolvedValueOnce([{ userId: SELLER }, { userId: OTHER }]);
    expect(await service.runPeriod('TR', '2027-01', NOW)).toEqual([]);
  });

  it('doping alımları aynı aylık faturada; yalnızca doping alan kullanıcıya da fatura', async () => {
    const purchase = (id: string, userId: string, amountMinor: bigint) => ({
      id,
      userId,
      listingTitle: 'Yeşil kazak',
      items: [
        { kind: 'SHOWCASE', days: 7, priceMinor: 24_900 },
        { kind: 'URGENT', days: 7, priceMinor: 7_900 },
      ],
      amountMinor,
      paidAt: new Date('2027-01-20T09:00:00Z'),
    });
    const { service, db } = setup({
      rows: [commissionRow(SELLER)],
      purchases: [purchase('p1', SELLER, 32_800n), purchase('p2', OTHER, 32_800n)],
      users: { [SELLER]: individual, [OTHER]: business },
    });
    expect(await service.runPeriod('TR', '2027-01', NOW)).toEqual([INV, INV]);
    // Mağaza kredisiyle alınan doping faturalanmaz (ADR-0058).
    expect(db.promotionPurchase.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: 'PAID', method: { not: 'CREDIT' } }),
      }),
    );
    const first = db.invoice.create.mock.calls[0]![0].data as {
      grossMinor: bigint;
      lines: { create: unknown[] };
    };
    expect(first.grossMinor).toBe(12_000n + 32_800n);
    expect(first.lines.create).toEqual([
      expect.objectContaining({ kind: 'COMMISSION', orderId: ORDER, purchaseId: null }),
      {
        kind: 'PROMOTION',
        orderId: null,
        purchaseId: 'p1',
        description: 'Vitrin (7 gün), Acil (7 gün) – Yeşil kazak',
        day: new Date('2027-01-20T00:00:00Z'),
        grossMinor: 32_800n,
        netMinor: 27_333n,
        vatMinor: 5_467n,
      },
    ]);
    expect(db.invoice.create.mock.calls[1]![0].data).toMatchObject({
      userId: OTHER,
      grossMinor: 32_800n,
    });
  });

  it('mağaza aboneliği aylık faturada plan adı ve dönemiyle', async () => {
    const { service, db } = setup({
      subscriptions: [
        {
          id: 's1',
          userId: OTHER,
          plan: 'gallery',
          months: 3,
          amountMinor: 399_900n,
          paidAt: new Date('2027-01-15T09:00:00Z'),
        },
      ],
      users: { [OTHER]: business },
    });
    expect(await service.runPeriod('TR', '2027-01', NOW)).toEqual([INV]);
    const data = db.invoice.create.mock.calls[0]![0].data as {
      userId: string;
      grossMinor: bigint;
      lines: { create: unknown[] };
    };
    expect(data).toMatchObject({ userId: OTHER, grossMinor: 399_900n });
    expect(data.lines.create).toEqual([
      {
        kind: 'SUBSCRIPTION',
        orderId: null,
        purchaseId: 's1',
        description: 'Mağaza aboneliği: Galeri (3 ay)',
        day: new Date('2027-01-15T00:00:00Z'),
        grossMinor: 399_900n,
        netMinor: 333_250n,
        vatMinor: 66_650n,
      },
    ]);
  });

  it('BG bireysel satıcı: vergi formundaki adres; eşzamanlı çalıştırmada tekil kısıt atlanır', async () => {
    const address = JSON.stringify({
      line: 'ул. Витоша 1',
      city: 'София',
      postalCode: '1000',
      country: 'BG',
    });
    const { service, db } = setup({
      rows: [commissionRow(SELLER)],
      users: {
        [SELLER]: { ...individual, legalNameEnc: null, taxInfo: { addressEnc: `enc:${address}` } },
      },
    });
    await service.runPeriod('BG', '2027-01', NOW);
    expect(db.invoice.create.mock.calls[0]![0].data).toMatchObject({
      number: '0000000001',
      currency: 'EUR',
      locale: 'bg',
      recipientNameEnc: 'enc:ayse',
      recipientAddressEnc: 'enc:ул. Витоша 1, 1000 София, BG',
    });
    db.invoice.create.mockRejectedValueOnce(Object.assign(new Error('unique'), { code: 'P2002' }));
    expect(await service.runPeriod('BG', '2027-01', NOW)).toEqual([]);
    db.invoice.create.mockRejectedValueOnce(new Error('db down'));
    await expect(service.runPeriod('BG', '2027-01', NOW)).rejects.toThrow('db down');
  });
});

describe('fatura kesimi', () => {
  it('PDF + sağlayıcı + depo + bildirim; kesilmiş fatura atlanır', async () => {
    const { service, db, store, storage, provider, notifications } = setup();
    expect(await service.issue('TR', INV, NOW)).toBe('ISSUED');
    const sent = provider.issue.mock.calls[0]![0] as Record<string, unknown>;
    expect(sent).toMatchObject({
      market: 'TR',
      number: 'ARG2027000000001',
      issuedAt: NOW,
      grossMinor: 12_000n,
      recipient: { business: false, name: 'Ayşe Yılmaz', taxId: '10000000146' },
      lines: [{ description: 'Yeşil kazak', grossMinor: 12_000n }],
    });
    expect(Buffer.from(sent.pdf as Uint8Array).toString('latin1', 0, 5)).toBe('%PDF-');
    expect(storage.put).toHaveBeenCalledWith(
      'invoices/tr/2027/ARG2027000000001.pdf',
      expect.any(Uint8Array),
      'application/pdf',
    );
    expect(db.invoice.updateMany.mock.calls[0]![0]).toEqual({
      where: { id: INV, status: { in: ['PENDING', 'FAILED'] } },
      data: {
        status: 'ISSUED',
        providerRef: 'ref-1',
        fileKey: 'invoices/tr/2027/ARG2027000000001.pdf',
        issuedAt: NOW,
        error: null,
      },
    });
    expect(notifications.notifySafely).toHaveBeenCalledWith(
      { market: 'TR', userId: SELLER },
      {
        type: 'invoiceIssued',
        data: {
          invoiceId: `tr_${INV}`,
          number: 'ARG2027000000001',
          period: '01.2027',
          amount: { amountMinor: 12_000, currency: 'TRY' },
        },
      },
    );

    store.current = invoice({ status: 'ISSUED' });
    expect(await service.issue('TR', INV, NOW)).toBe('SKIPPED');
    db.invoice.findUnique.mockResolvedValueOnce(null);
    expect(await service.issue('TR', INV, NOW)).toBe('SKIPPED');
    // Eşzamanlı kesimde durum değişmişse bildirim yinelenmez.
    store.current = invoice({ status: 'FAILED' });
    db.invoice.updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await service.issue('TR', INV, NOW)).toBe('SKIPPED');
    expect(notifications.notifySafely).toHaveBeenCalledTimes(1);
  });

  it('sağlayıcı hatası işi düşürür; son denemede FAILED', async () => {
    const { service, db, provider } = setup();
    provider.issue.mockRejectedValueOnce(new Error('entegratör kapalı'));
    await expect(service.issue('TR', INV, NOW)).rejects.toThrow('entegratör kapalı');
    await service.markFailed('TR', INV, 'x'.repeat(600));
    const call = db.invoice.updateMany.mock.calls[0]![0] as { data: { error: string } };
    expect(call).toMatchObject({ where: { id: INV, status: 'PENDING' } });
    expect(call.data.error).toHaveLength(500);
  });
});

describe('fatura listeleri ve indirme', () => {
  it('satıcı yalnızca kendi kesilmiş faturalarını görür ve indirir', async () => {
    const { service, db, store, storage } = setup();
    db.invoice.findMany.mockResolvedValueOnce(
      Array.from({ length: INVOICE_PAGE_SIZE + 1 }, () => invoice({ status: 'ISSUED' })),
    );
    const page = await service.listMine(seller, 0);
    expect(page.hasMore).toBe(true);
    expect(page.items).toHaveLength(INVOICE_PAGE_SIZE);
    expect(page.items[0]).toEqual({
      id: `tr_${INV}`,
      number: 'ARG2027000000001',
      period: '2027-01',
      status: 'ISSUED',
      net: { amountMinor: 10_000, currency: 'TRY' },
      vat: { amountMinor: 2_000, currency: 'TRY' },
      gross: { amountMinor: 12_000, currency: 'TRY' },
      issuedAt: null,
      cancelledAt: null,
    });
    expect(db.invoice.findMany.mock.calls[0]![0]).toMatchObject({
      where: { userId: SELLER, status: { in: ['ISSUED', 'CANCELLED'] } },
    });

    expect((await rejection(service.downloadMine(seller, `tr_${INV}`))).key).toBe(
      'payment.errors.invoiceNotReady',
    );
    store.current = invoice({ status: 'ISSUED', fileKey: 'invoices/tr/2027/x.pdf' });
    expect(await service.downloadMine(seller, `tr_${INV}`)).toEqual({
      url: 'https://s3.example/invoice',
    });
    expect(storage.createDownload).toHaveBeenCalledWith(
      'invoices/tr/2027/x.pdf',
      300,
      'ARG2027000000001.pdf',
    );
    const stranger = { userId: OTHER, market: 'TR' } as AuthUser;
    expect((await rejection(service.downloadMine(stranger, `tr_${INV}`))).key).toBe(
      'common.errors.notFound',
    );
    expect((await rejection(service.downloadMine(seller, `bg_${INV}`))).key).toBe(
      'common.errors.notFound',
    );
    db.invoice.findUnique.mockResolvedValueOnce(null);
    expect((await rejection(service.downloadMine(seller, `tr_${INV}`))).key).toBe(
      'common.errors.notFound',
    );
  });

  it('personel listesi: filtre, alıcı adı çözülür, hata yalnızca başarısızda', async () => {
    const { service, db } = setup();
    db.invoice.findMany.mockResolvedValueOnce([
      invoice({ status: 'FAILED', error: 'timeout' }),
      invoice({ status: 'ISSUED', error: 'eski' }),
    ]);
    const page = await service.list('TR', { status: 'FAILED', period: '2027-01', page: 1 });
    expect(db.invoice.findMany.mock.calls[0]![0]).toMatchObject({
      where: { status: 'FAILED', period: '2027-01' },
      skip: INVOICE_PAGE_SIZE,
    });
    expect(page.items[0]).toMatchObject({
      sellerId: `tr_${SELLER}`,
      recipientName: 'Ayşe Yılmaz',
      business: false,
      error: 'timeout',
    });
    expect(page.items[1]!.error).toBeNull();
    await service.list('TR', { page: 0 });
    expect(db.invoice.findMany.mock.calls[1]![0]).toMatchObject({ where: {} });
  });

  it('personel indirmesi denetlenir', async () => {
    const { service, store, audit } = setup();
    store.current = invoice({ status: 'CANCELLED', fileKey: 'k.pdf' });
    await service.download('TR', `tr_${INV}`, staff, META);
    expect(audit.record.mock.calls[0]![2]).toMatchObject({
      action: 'finance.invoice_downloaded',
      actorId: STAFF,
      targetId: INV,
    });
  });
});

describe('personel eylemleri', () => {
  it('elle dönem çalıştırma denetlenir', async () => {
    const { service, audit } = setup();
    expect(await service.runByStaff('TR', '2020-01', staff, META)).toEqual([]);
    expect(audit.record.mock.calls[0]![2]).toMatchObject({
      action: 'finance.invoices_run',
      metadata: { period: '2020-01', created: 0 },
    });
  });

  it('yeniden deneme yalnızca başarısız faturada', async () => {
    const { service, store, audit } = setup();
    expect((await rejection(service.retry('TR', `tr_${INV}`, staff, META))).key).toBe(
      'payment.errors.invoiceNotRetryable',
    );
    store.current = invoice({ status: 'FAILED' });
    expect(await service.retry('TR', `tr_${INV}`, staff, META)).toBe(INV);
    expect(audit.record.mock.calls[0]![2]).toMatchObject({ action: 'finance.invoice_retried' });
  });

  it('iptal: sağlayıcıda iptal, kayıt kalır, gerekçe denetlenir', async () => {
    const { service, db, store, provider, audit } = setup();
    expect(
      (await rejection(service.cancel('TR', `tr_${INV}`, 'Yanlış dönem', staff, META, NOW))).key,
    ).toBe('payment.errors.invoiceNotCancellable');
    store.current = invoice({ status: 'ISSUED', providerRef: 'ref-1' });
    await service.cancel('TR', `tr_${INV}`, 'Yanlış dönem', staff, META, NOW);
    expect(provider.cancel).toHaveBeenCalledWith('ref-1', 'Yanlış dönem');
    expect(db.invoice.updateMany.mock.calls[0]![0]).toEqual({
      where: { id: INV, status: 'ISSUED' },
      data: {
        status: 'CANCELLED',
        cancelledAt: NOW,
        cancelledById: STAFF,
        cancelNote: 'Yanlış dönem',
      },
    });
    expect(audit.record.mock.calls[0]![2]).toMatchObject({
      action: 'finance.invoice_cancelled',
      metadata: { note: 'Yanlış dönem' },
    });
    db.invoice.updateMany.mockResolvedValueOnce({ count: 0 });
    expect(
      (await rejection(service.cancel('TR', `tr_${INV}`, 'Yanlış dönem', staff, META, NOW))).key,
    ).toBe('payment.errors.invoiceNotCancellable');
  });

  it('dönem etiketi', () => {
    expect(periodLabel('2027-01')).toBe('01.2027');
  });
});
