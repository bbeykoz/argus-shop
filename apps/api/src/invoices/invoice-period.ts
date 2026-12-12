import { addDays } from '../finance/finance-dashboard.service.js';
import { dayStart, vatSplit } from '../finance-reports/report-context.js';
import type { Database } from '../infra/database-router.js';
import { localDate } from '../orders/deadlines.js';

const PERIOD = /^(\d{4})-(0[1-9]|1[0-2])$/;

export const isPeriod = (value: string) => PERIOD.test(value);

/** `YYYY-MM` ayının ilk ve son günü (`yyyy-aa-gg`). */
export function periodDays(period: string): { first: string; last: string } {
  const match = PERIOD.exec(period);
  if (!match) throw new Error(`Geçersiz dönem: ${period}`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const next =
    month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`;
  return { first: `${period}-01`, last: addDays(next, -1) };
}

/** Ayın [başlangıç, bitiş) UTC aralığı, marketin saat diliminde. */
export function periodRange(period: string, timeZone: string): { from: Date; to: Date } {
  const { first, last } = periodDays(period);
  return { from: dayStart(first, timeZone), to: dayStart(addDays(last, 1), timeZone) };
}

/** Yerel takvimde bir önceki ay (aylık iş ayın ilk günü önceki ayı faturalar). */
export function previousPeriod(now: Date, timeZone: string): string {
  const [year, month] = localDate(now, timeZone).split('-').map(Number) as [number, number];
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`;
}

/** Dönem kapanmış mı: yalnızca geçmiş aylar faturalanır. */
export function isClosedPeriod(period: string, now: Date, timeZone: string): boolean {
  return period < localDate(now, timeZone).slice(0, 7);
}

export type InvoiceLineKind = 'COMMISSION' | 'PROMOTION' | 'SUBSCRIPTION';

export interface InvoiceLineDraft {
  readonly kind: InvoiceLineKind;
  /** Komisyonda sipariş, dopingde satın alma kimliği. */
  readonly reference: string;
  readonly description: string;
  readonly day: string;
  readonly grossMinor: bigint;
  readonly netMinor: bigint;
  readonly vatMinor: bigint;
}

interface Row {
  readonly orderId: string;
  readonly sellerId: string;
  readonly listingTitle: string;
  readonly day: string;
  readonly commission: bigint;
  readonly buyerServiceFeeMinor: bigint;
  readonly sellerCommissionMinor: bigint;
}

const clamp = (value: bigint, min: bigint, max: bigint) =>
  value < min ? min : value > max ? max : value;

/**
 * Dönemde satıcılardan kesilen komisyon, satıcı ve sipariş bazında (ADR-0055). Kaynak defterdir:
 * siparişin dönemdeki `PLATFORM_COMMISSION` hareketlerinin net toplamından alıcı hizmet bedeli
 * düşülür (alıcıya fatura kesilmez), satıcı komisyonuyla sınırlanır. Dönem içindeki kısmi iade
 * aynı satırda netleşir; dönem sonrası geri alma bu faturayı değiştirmez (iade faturası sonra).
 */
export async function periodCommissions(
  db: Database,
  period: string,
  timeZone: string,
  vatRateBps: number,
): Promise<Map<string, InvoiceLineDraft[]>> {
  const { from, to } = periodRange(period, timeZone);
  const rows = await db.$queryRaw<Row[]>`
    SELECT o.id AS "orderId", o."sellerId" AS "sellerId", o."listingTitle" AS "listingTitle",
      to_char((MIN(e."createdAt") AT TIME ZONE 'UTC') AT TIME ZONE ${timeZone}, 'YYYY-MM-DD') AS day,
      SUM(p."amountMinor")::bigint AS commission,
      o."buyerServiceFeeMinor" AS "buyerServiceFeeMinor",
      o."sellerCommissionMinor" AS "sellerCommissionMinor"
    FROM "Posting" p
    JOIN "JournalEntry" e ON e.id = p."entryId"
    JOIN "LedgerAccount" a ON a.id = p."accountId"
    JOIN "Order" o ON o.id = e."orderId"
    WHERE a.type = 'PLATFORM_COMMISSION' AND e."createdAt" >= ${from} AND e."createdAt" < ${to}
    GROUP BY o.id
    HAVING SUM(p."amountMinor") > 0
    ORDER BY o."sellerId", day, o.id`;
  const bySeller = new Map<string, InvoiceLineDraft[]>();
  for (const row of rows) {
    const gross = clamp(row.commission - row.buyerServiceFeeMinor, 0n, row.sellerCommissionMinor);
    if (gross === 0n) continue;
    const { net, vat } = vatSplit(gross, vatRateBps);
    const lines = bySeller.get(row.sellerId) ?? [];
    lines.push({
      kind: 'COMMISSION',
      reference: row.orderId,
      description: row.listingTitle.slice(0, 200),
      day: row.day,
      grossMinor: gross,
      netMinor: net,
      vatMinor: vat,
    });
    bySeller.set(row.sellerId, lines);
  }
  return bySeller;
}

/**
 * Dönemde ödenen doping ve vitrin alımları, kullanıcı bazında (ADR-0056). Kartla veya cüzdanla
 * ödenmiş olması fark etmez; fiyat KDV dahildir. Açıklama belge dilinde çağırandan gelir.
 */
export async function periodPromotions(
  db: Database,
  period: string,
  timeZone: string,
  vatRateBps: number,
  describe: (purchase: { readonly items: unknown; readonly listingTitle: string }) => string,
): Promise<Map<string, InvoiceLineDraft[]>> {
  const { from, to } = periodRange(period, timeZone);
  // Mağaza kredisiyle alınan doping faturalanmaz: kredi abonelik satırında (ADR-0058).
  const rows = await db.promotionPurchase.findMany({
    where: { status: 'PAID', method: { not: 'CREDIT' }, paidAt: { gte: from, lt: to } },
    orderBy: [{ userId: 'asc' }, { paidAt: 'asc' }, { id: 'asc' }],
  });
  const byUser = new Map<string, InvoiceLineDraft[]>();
  for (const row of rows) {
    const { net, vat } = vatSplit(row.amountMinor, vatRateBps);
    const lines = byUser.get(row.userId) ?? [];
    lines.push({
      kind: 'PROMOTION',
      reference: row.id,
      description: describe(row).slice(0, 200),
      day: localDate(row.paidAt!, timeZone),
      grossMinor: row.amountMinor,
      netMinor: net,
      vatMinor: vat,
    });
    byUser.set(row.userId, lines);
  }
  return byUser;
}

/**
 * Dönemde ödenen mağaza abonelikleri, kullanıcı bazında (ADR-0057). Otomatik yenilemeler dahil;
 * fiyat KDV dahildir. Açıklama belge dilinde çağırandan gelir.
 */
export async function periodSubscriptions(
  db: Database,
  period: string,
  timeZone: string,
  vatRateBps: number,
  describe: (purchase: { readonly plan: string; readonly months: number }) => string,
): Promise<Map<string, InvoiceLineDraft[]>> {
  const { from, to } = periodRange(period, timeZone);
  const rows = await db.storePurchase.findMany({
    where: { status: 'PAID', paidAt: { gte: from, lt: to } },
    orderBy: [{ userId: 'asc' }, { paidAt: 'asc' }, { id: 'asc' }],
  });
  const byUser = new Map<string, InvoiceLineDraft[]>();
  for (const row of rows) {
    const { net, vat } = vatSplit(row.amountMinor, vatRateBps);
    const lines = byUser.get(row.userId) ?? [];
    lines.push({
      kind: 'SUBSCRIPTION',
      reference: row.id,
      description: describe(row).slice(0, 200),
      day: localDate(row.paidAt!, timeZone),
      grossMinor: row.amountMinor,
      netMinor: net,
      vatMinor: vat,
    });
    byUser.set(row.userId, lines);
  }
  return byUser;
}

/** İki satır kümesini kullanıcı bazında birleştirir (aylık tek fatura). */
export function mergeLines(
  ...sources: readonly ReadonlyMap<string, readonly InvoiceLineDraft[]>[]
): Map<string, InvoiceLineDraft[]> {
  const result = new Map<string, InvoiceLineDraft[]>();
  for (const source of sources) {
    for (const [userId, lines] of source) {
      result.set(userId, [...(result.get(userId) ?? []), ...lines]);
    }
  }
  return result;
}

/** Satırların toplamı; net + KDV = brüt her satırda olduğu için toplamda da sağlanır. */
export function totalsOf(lines: readonly InvoiceLineDraft[]) {
  return lines.reduce(
    (sum, line) => ({
      grossMinor: sum.grossMinor + line.grossMinor,
      netMinor: sum.netMinor + line.netMinor,
      vatMinor: sum.vatMinor + line.vatMinor,
    }),
    { grossMinor: 0n, netMinor: 0n, vatMinor: 0n },
  );
}
