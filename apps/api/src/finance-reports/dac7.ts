import { getMarketConfig, type FinanceConfig } from '@argus/config';
import { encodeId, type Market } from '@argus/types';
import type { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { Database } from '../infra/database-router.js';
import { localDate } from '../orders/deadlines.js';
import {
  chunks,
  dayStart,
  minor,
  periodBounds,
  type ReportContext,
  type ReportOutput,
} from './report-context.js';
import type { CellValue, Column } from './xlsx.js';

export type Dac7Thresholds = NonNullable<FinanceConfig['dac7']>;

/** DAC7'de bir siparişin katkısı (Directive (EU) 2021/514, Ek V). */
export interface Dac7Order {
  readonly sellerId: string;
  /** 1–4 */
  readonly quarter: number;
  /** Satıcıya ödenen/alacaklandırılan bedel: ürün bedeli − alıcıya iade (alt sınır 0). */
  readonly consideration: bigint;
  /** Platformun satıcıdan kestiği komisyon (alıcı hizmet bedeli hariç). */
  readonly fees: bigint;
}

export interface Dac7Seller {
  readonly sellerId: string;
  readonly quarters: readonly { consideration: bigint; fees: bigint; activities: number }[];
  readonly consideration: bigint;
  readonly fees: bigint;
  readonly activities: number;
}

interface OrderAggregate {
  readonly sellerId: string;
  readonly month: string;
  readonly itemMinor: bigint;
  readonly sellerCommissionMinor: bigint;
  readonly buyerServiceFeeMinor: bigint;
  readonly commission: bigint;
  readonly refunded: bigint;
}

const clamp = (value: bigint, min: bigint, max: bigint) =>
  value < min ? min : value > max ? max : value;

/**
 * Dönemde tamamlanan siparişler (yerel ay ile çeyrek). Komisyon ve iade defterden, siparişin
 * tüm kayıtlarından okunur: kısmi iadede bedel ve komisyon iade oranında azalır.
 */
export async function dac7Orders(
  db: Database,
  from: Date,
  to: Date,
  timeZone: string,
  sellerId?: string,
): Promise<Dac7Order[]> {
  const rows = await db.$queryRaw<OrderAggregate[]>`
    SELECT o."sellerId" AS "sellerId",
      to_char((o."completedAt" AT TIME ZONE 'UTC') AT TIME ZONE ${timeZone}, 'MM') AS month,
      o."itemMinor" AS "itemMinor",
      o."sellerCommissionMinor" AS "sellerCommissionMinor",
      o."buyerServiceFeeMinor" AS "buyerServiceFeeMinor",
      COALESCE(SUM(p."amountMinor") FILTER (WHERE a.type = 'PLATFORM_COMMISSION'), 0)::bigint AS commission,
      COALESCE(SUM(p."amountMinor") FILTER (WHERE a.type = 'REFUNDS'), 0)::bigint AS refunded
    FROM "Order" o
    LEFT JOIN "JournalEntry" e ON e."orderId" = o.id
    LEFT JOIN "Posting" p ON p."entryId" = e.id
    LEFT JOIN "LedgerAccount" a ON a.id = p."accountId"
    WHERE o.status = 'COMPLETED' AND o."completedAt" >= ${from} AND o."completedAt" < ${to}
      AND (${sellerId ?? null}::uuid IS NULL OR o."sellerId" = ${sellerId ?? null}::uuid)
    GROUP BY o.id`;
  return rows.map((r) => ({
    sellerId: r.sellerId,
    quarter: Math.floor((Number(r.month) - 1) / 3) + 1,
    consideration: clamp(r.itemMinor - r.refunded, 0n, r.itemMinor),
    fees: clamp(r.commission - r.buyerServiceFeeMinor, 0n, r.sellerCommissionMinor),
  }));
}

/** Satıcı başına çeyreklik ve yıllık toplamlar. */
export function aggregateDac7(orders: readonly Dac7Order[]): Dac7Seller[] {
  const sellers = new Map<string, { consideration: bigint; fees: bigint; activities: number }[]>();
  for (const order of orders) {
    const quarters =
      sellers.get(order.sellerId) ??
      [0, 1, 2, 3].map(() => ({ consideration: 0n, fees: 0n, activities: 0 }));
    const q = quarters[order.quarter - 1]!;
    q.consideration += order.consideration;
    q.fees += order.fees;
    q.activities += 1;
    sellers.set(order.sellerId, quarters);
  }
  return [...sellers].map(([sellerId, quarters]) => ({
    sellerId,
    quarters,
    consideration: quarters.reduce((sum, q) => sum + q.consideration, 0n),
    fees: quarters.reduce((sum, q) => sum + q.fees, 0n),
    activities: quarters.reduce((sum, q) => sum + q.activities, 0),
  }));
}

/**
 * Raporlanır mı: 30 veya daha fazla satış ya da 2.000 €'yu aşan bedel. İkisinin de altında
 * kalan satıcı raporlanmaz (direktifin muafiyeti).
 */
export function isReportable(
  totals: Pick<Dac7Seller, 'activities' | 'consideration'>,
  thresholds: Dac7Thresholds,
): boolean {
  return (
    totals.activities >= thresholds.reportableMinActivities ||
    totals.consideration > BigInt(thresholds.reportableMaxConsiderationMinor)
  );
}

/** Vergi bilgileri istenmeli mi: raporlama eşiğinden önceki toplama eşiği. */
export function needsTaxInfo(
  totals: Pick<Dac7Seller, 'activities' | 'consideration'>,
  thresholds: Dac7Thresholds,
): boolean {
  return (
    totals.activities >= thresholds.collectFromActivities ||
    totals.consideration >= BigInt(thresholds.collectFromConsiderationMinor)
  );
}

export interface TaxAddress {
  readonly line: string;
  readonly city: string;
  readonly postalCode: string;
  readonly country: string;
}

export function formatAddress(address: TaxAddress | null): string | null {
  if (!address) return null;
  return [address.line, `${address.postalCode} ${address.city}`.trim(), address.country]
    .filter(Boolean)
    .join(', ');
}

/**
 * DAC7 çalışma dosyası (ADR-0054): takvim yılında tamamlanan siparişlerden satıcı başına
 * çeyreklik bedel, komisyon ve işlem sayısı; kimlik, vergi numarası, doğum tarihi, adres ve
 * IBAN. Raporlanacak satıcılar üstte; eksik alanlar ayrı sütunda.
 */
export async function dac7Report(ctx: ReportContext, pii: PiiCrypto): Promise<ReportOutput> {
  const thresholds = getMarketConfig(ctx.market).finance.dac7;
  if (!thresholds) throw new RangeError(`DAC7 bu markette yok: ${ctx.market}`);
  const { db, market, t } = ctx;
  const { from, to } = periodBounds(ctx);
  const sellers = aggregateDac7(await dac7Orders(db, from, to, ctx.timeZone));
  const details = await sellerDetails(
    db,
    market,
    pii,
    sellers.map((s) => s.sellerId),
  );
  const yes = t('admin.financeReports.file.yes');
  const no = t('admin.financeReports.file.no');

  const sorted = sellers
    .map((s) => ({ ...s, reportable: isReportable(s, thresholds) }))
    .sort(
      (a, b) =>
        Number(b.reportable) - Number(a.reportable) ||
        (b.consideration > a.consideration ? 1 : b.consideration < a.consideration ? -1 : 0),
    );
  const rows: CellValue[][] = sorted.map((s) => {
    const d = details.get(s.sellerId);
    const business = d?.type === 'BUSINESS';
    const missing = [
      !d?.name && 'name',
      !d?.tin && 'tin',
      !business && !d?.birthDate && 'birthDate',
      !d?.address && 'address',
      !d?.iban && 'iban',
    ]
      .filter((m): m is string => Boolean(m))
      .map((m) => t(`admin.financeReports.file.columns.${m as 'tin'}`));
    return [
      encodeId(market, s.sellerId),
      d ? t(`admin.financeReports.file.sellerType.${d.type}`) : null,
      d?.name ?? null,
      d?.tin ?? null,
      d?.tin ? market : null,
      d?.vatNumber ?? null,
      d?.birthDate ?? null,
      d?.address ?? null,
      d?.iban ?? null,
      d?.holder ?? null,
      ...s.quarters.flatMap((q) => [minor(q.consideration), minor(q.fees), q.activities]),
      minor(s.consideration),
      minor(s.fees),
      s.activities,
      s.reportable ? yes : no,
      missing.join(', ') || null,
    ];
  });
  const c = (key: string) => t(`admin.financeReports.file.columns.${key as 'day'}`);
  const quarterColumns: Column[] = [1, 2, 3, 4].flatMap((q) => [
    {
      header: t('admin.financeReports.file.dac7.consideration', { quarter: q }),
      type: 'money',
      width: 16,
    },
    { header: t('admin.financeReports.file.dac7.fees', { quarter: q }), type: 'money', width: 14 },
    {
      header: t('admin.financeReports.file.dac7.activities', { quarter: q }),
      type: 'integer',
      width: 12,
    },
  ]);
  return {
    sheets: [
      {
        name: t('admin.financeReports.file.dac7.sellers'),
        columns: [
          { header: c('seller'), type: 'text', width: 42 },
          { header: c('sellerType'), type: 'text', width: 14 },
          { header: c('name'), type: 'text', width: 30 },
          { header: c('tin'), type: 'text', width: 16 },
          { header: c('tinCountry'), type: 'text', width: 10 },
          { header: c('vatNumber'), type: 'text', width: 16 },
          { header: c('birthDate'), type: 'date', width: 12 },
          { header: c('address'), type: 'text', width: 44 },
          { header: c('iban'), type: 'text', width: 30 },
          { header: c('accountHolder'), type: 'text', width: 26 },
          ...quarterColumns,
          { header: c('totalConsideration'), type: 'money', width: 18 },
          { header: c('totalFees'), type: 'money', width: 16 },
          { header: c('totalActivities'), type: 'integer', width: 12 },
          { header: c('reportable'), type: 'text', width: 12 },
          { header: c('missing'), type: 'text', width: 30 },
        ],
        rows,
      },
    ],
    rowCount: rows.length,
  };
}

interface SellerDetail {
  readonly type: 'INDIVIDUAL' | 'BUSINESS';
  readonly name: string | null;
  readonly tin: string | null;
  readonly vatNumber: string | null;
  readonly birthDate: string | null;
  readonly address: string | null;
  readonly iban: string | null;
  readonly holder: string | null;
}

async function sellerDetails(
  db: Database,
  market: Market,
  pii: PiiCrypto,
  ids: readonly string[],
): Promise<Map<string, SellerDetail>> {
  const out = new Map<string, SellerDetail>();
  const open = (value: string | null | undefined) => (value ? pii.decrypt(market, value) : null);
  for (const part of chunks(ids, 500)) {
    const users = await db.user.findMany({
      where: { id: { in: part } },
      select: {
        id: true,
        type: true,
        legalNameEnc: true,
        nationalIdEnc: true,
        business: true,
        taxInfo: true,
        bankAccounts: {
          where: { deletedAt: null },
          orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
          take: 1,
        },
      },
    });
    for (const u of users) {
      const business =
        u.type === 'BUSINESS' && u.business?.status === 'APPROVED' ? u.business : null;
      const taxAddress = u.taxInfo ? (JSON.parse(open(u.taxInfo.addressEnc)!) as TaxAddress) : null;
      const bank = u.bankAccounts[0];
      out.set(u.id, {
        type: business ? 'BUSINESS' : 'INDIVIDUAL',
        name: business ? business.legalName : open(u.legalNameEnc),
        tin: business ? open(business.taxIdEnc) : open(u.nationalIdEnc),
        vatNumber: business?.vatNumber ?? null,
        birthDate: u.taxInfo ? open(u.taxInfo.birthDateEnc) : null,
        address: business
          ? formatAddress({
              line: business.addressLine,
              city: business.city,
              postalCode: business.postalCode ?? '',
              country: market,
            })
          : formatAddress(taxAddress),
        iban: bank ? open(bank.ibanEnc) : null,
        holder: bank ? open(bank.holderNameEnc) : null,
      });
    }
  }
  return out;
}

export interface TaxInfoState {
  /** Bu satıcıdan DAC7 vergi bilgisi istenebilir mi (AB marketi, bireysel satıcı). */
  readonly applies: boolean;
  /** Bu yılki satışlar toplama eşiğine geldi: bilgi zorunlu. */
  readonly required: boolean;
  readonly completed: boolean;
}

/**
 * Satıcının bu yılki DAC7 durumu. Onaylı kurumsal satıcının bilgileri kurumsal profilden gelir;
 * vergi bilgisi formu yalnızca bireysel satıcı içindir.
 */
export async function taxInfoState(
  db: Database,
  market: Market,
  userId: string,
  now = new Date(),
): Promise<TaxInfoState> {
  const config = getMarketConfig(market);
  const thresholds = config.finance.dac7;
  if (!thresholds) return { applies: false, required: false, completed: false };
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      type: true,
      business: { select: { status: true } },
      taxInfo: { select: { userId: true } },
    },
  });
  if (!user || (user.type === 'BUSINESS' && user.business?.status === 'APPROVED')) {
    return { applies: false, required: false, completed: false };
  }
  const year = Number(localDate(now, config.timeZone).slice(0, 4));
  const from = dayStart(`${year}-01-01`, config.timeZone);
  const to = dayStart(`${year + 1}-01-01`, config.timeZone);
  const [totals] = aggregateDac7(await dac7Orders(db, from, to, config.timeZone, userId));
  return {
    applies: true,
    required: totals ? needsTaxInfo(totals, thresholds) : false,
    completed: Boolean(user.taxInfo),
  };
}
