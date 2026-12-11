import { getMarketConfig } from '@argus/config';

import { loadTranslations, pick } from '../catalog/translations.js';
import { encodeId, type Locale } from '@argus/types';
import {
  chunks,
  minor,
  periodBounds,
  vatSplit,
  type ReportContext,
  type ReportOutput,
} from './report-context.js';
import type { CellValue, Column, Sheet } from './xlsx.js';

interface CommissionRow {
  readonly orderId: string | null;
  readonly day: string;
  readonly commission: bigint;
}

/**
 * Dönemsel komisyon raporu (ADR-0054). Kaynak defterdir: dönemde `PLATFORM_COMMISSION`
 * hesabına yazılan tutarlar (satıcı komisyonu ve alıcı hizmet bedeli), sipariş ve yerel gün
 * bazında. Kısmi iade ve geri alma kayıtları aynı siparişte eksi olarak yansır. Oranlar KDV
 * dahildir; her satır net ve KDV olarak ayrılır, özet satırların toplamıdır.
 */
export async function commissionReport(ctx: ReportContext): Promise<ReportOutput> {
  const { db, market, t } = ctx;
  const { vatRateBps } = getMarketConfig(market).finance;
  const { from, to } = periodBounds(ctx);
  const rows = await db.$queryRaw<CommissionRow[]>`
    SELECT e."orderId" AS "orderId",
      to_char((e."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${ctx.timeZone}, 'YYYY-MM-DD') AS day,
      SUM(p."amountMinor")::bigint AS commission
    FROM "Posting" p
    JOIN "JournalEntry" e ON e.id = p."entryId"
    JOIN "LedgerAccount" a ON a.id = p."accountId"
    WHERE a.type = 'PLATFORM_COMMISSION' AND e."createdAt" >= ${from} AND e."createdAt" < ${to}
    GROUP BY e."orderId", day
    HAVING SUM(p."amountMinor") <> 0
    ORDER BY day, e."orderId"`;

  const orderIds = [...new Set(rows.flatMap((r) => (r.orderId ? [r.orderId] : [])))];
  const orders = new Map<
    string,
    {
      listingId: string;
      listingTitle: string;
      sellerId: string;
      fulfillment: string;
      itemMinor: bigint;
    }
  >();
  for (const ids of chunks(orderIds)) {
    const found = await db.order.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        listingId: true,
        listingTitle: true,
        sellerId: true,
        fulfillment: true,
        itemMinor: true,
      },
    });
    for (const o of found) orders.set(o.id, o);
  }
  const listingIds = [...new Set([...orders.values()].map((o) => o.listingId))];
  const sellerIds = [...new Set([...orders.values()].map((o) => o.sellerId))];
  const categoryOf = new Map<string, string>();
  for (const ids of chunks(listingIds)) {
    const listings = await db.listing.findMany({
      where: { id: { in: ids } },
      select: { id: true, categoryId: true },
    });
    for (const l of listings) categoryOf.set(l.id, l.categoryId);
  }
  const sellers = new Map<string, { type: string; name: string | null }>();
  for (const ids of chunks(sellerIds)) {
    const users = await db.user.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        type: true,
        profile: { select: { displayName: true } },
        business: { select: { legalName: true, status: true } },
      },
    });
    for (const u of users) {
      const legal = u.business?.status === 'APPROVED' ? u.business.legalName : null;
      sellers.set(u.id, { type: u.type, name: legal ?? u.profile?.displayName ?? null });
    }
  }
  const categoryIds = [...new Set(categoryOf.values())];
  const names = await loadTranslations(db, 'CATEGORY', categoryIds);
  const keys = new Map(
    (
      await db.category.findMany({
        where: { id: { in: categoryIds } },
        select: { id: true, key: true },
      })
    ).map((c) => [c.id, c.key]),
  );
  const locales: Locale[] = [ctx.locale, getMarketConfig(market).defaultLocale, 'tr'];
  const categoryName = (id: string | undefined) =>
    id ? (pick(names, id, 'name', locales, keys.get(id) ?? id) ?? id) : null;

  const other = t('admin.financeReports.file.other');
  const detail: CellValue[][] = [];
  const summary = new Map<
    string,
    {
      category: string;
      type: string;
      orders: Set<string>;
      item: bigint;
      gross: bigint;
      net: bigint;
      vat: bigint;
    }
  >();
  for (const row of rows) {
    const order = row.orderId ? orders.get(row.orderId) : undefined;
    const seller = order ? sellers.get(order.sellerId) : undefined;
    const category = order ? categoryName(categoryOf.get(order.listingId)) : null;
    const type = seller
      ? t(`admin.financeReports.file.sellerType.${seller.type as 'INDIVIDUAL'}`)
      : null;
    const { net, vat } = vatSplit(row.commission, vatRateBps);
    detail.push([
      row.day,
      row.orderId ? encodeId(market, row.orderId) : other,
      order?.listingTitle ?? null,
      category,
      order ? encodeId(market, order.sellerId) : null,
      seller?.name ?? null,
      type,
      order ? t(`admin.financeReports.file.fulfillment.${order.fulfillment as 'SHIPPING'}`) : null,
      minor(order?.itemMinor),
      minor(row.commission),
      minor(net),
      minor(vat),
    ]);
    const key = `${category ?? other}\u0000${type ?? ''}`;
    const group = summary.get(key) ?? {
      category: category ?? other,
      type: type ?? '',
      orders: new Set<string>(),
      item: 0n,
      gross: 0n,
      net: 0n,
      vat: 0n,
    };
    if (row.orderId && !group.orders.has(row.orderId)) {
      group.orders.add(row.orderId);
      group.item += order?.itemMinor ?? 0n;
    }
    group.gross += row.commission;
    group.net += net;
    group.vat += vat;
    summary.set(key, group);
  }

  const c = (key: string) => t(`admin.financeReports.file.columns.${key as 'day'}`);
  const detailColumns: Column[] = [
    { header: c('day'), type: 'date', width: 12 },
    { header: c('order'), type: 'text', width: 42 },
    { header: c('listing'), type: 'text', width: 36 },
    { header: c('category'), type: 'text', width: 28 },
    { header: c('seller'), type: 'text', width: 42 },
    { header: c('sellerName'), type: 'text', width: 28 },
    { header: c('sellerType'), type: 'text', width: 14 },
    { header: c('fulfillment'), type: 'text', width: 18 },
    { header: c('itemPrice'), type: 'money', width: 16 },
    { header: c('commissionGross'), type: 'money', width: 18 },
    { header: c('commissionNet'), type: 'money', width: 16 },
    { header: c('vat'), type: 'money', width: 14 },
  ];
  const groups = [...summary.values()].sort(
    (a, b) => a.category.localeCompare(b.category, ctx.locale) || a.type.localeCompare(b.type),
  );
  const totals = groups.reduce(
    (sum, g) => ({
      orders: sum.orders + g.orders.size,
      item: sum.item + g.item,
      gross: sum.gross + g.gross,
      net: sum.net + g.net,
      vat: sum.vat + g.vat,
    }),
    { orders: 0, item: 0n, gross: 0n, net: 0n, vat: 0n },
  );
  const summarySheet: Sheet = {
    name: t('admin.financeReports.file.commission.summary'),
    columns: [
      { header: c('category'), type: 'text', width: 32 },
      { header: c('sellerType'), type: 'text', width: 14 },
      { header: c('orders'), type: 'integer', width: 12 },
      { header: c('itemPrice'), type: 'money', width: 18 },
      { header: c('commissionGross'), type: 'money', width: 18 },
      { header: c('commissionNet'), type: 'money', width: 16 },
      { header: c('vat'), type: 'money', width: 14 },
    ],
    rows: [
      ...groups.map((g) => [
        g.category,
        g.type,
        g.orders.size,
        minor(g.item),
        minor(g.gross),
        minor(g.net),
        minor(g.vat),
      ]),
      [
        t('admin.financeReports.file.total'),
        null,
        totals.orders,
        minor(totals.item),
        minor(totals.gross),
        minor(totals.net),
        minor(totals.vat),
      ],
    ],
  };
  return {
    sheets: [
      summarySheet,
      {
        name: t('admin.financeReports.file.commission.detail'),
        columns: detailColumns,
        rows: detail,
      },
    ],
    rowCount: detail.length,
  };
}
