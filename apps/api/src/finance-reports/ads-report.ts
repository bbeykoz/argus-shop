import { encodeId } from '@argus/types';
import type { ReportContext, ReportOutput } from './report-context.js';
import type { CellValue, Column, Sheet } from './xlsx.js';

interface AdRow {
  readonly day: string;
  readonly campaignId: string;
  readonly slot: string;
  readonly impressions: number;
  readonly clicks: number;
}

const rate = (clicks: number, impressions: number) =>
  impressions > 0 ? clicks / impressions : null;

/**
 * Reklam raporu (Faz 8g, ADR-0059): dönemdeki doğrudan kampanyaların gösterim, tıklama ve tıklama
 * oranı; kampanya özeti ve gün × yer ayrıntısı. Ücret sözleşmeyle alındığı için tutar yoktur;
 * faturalama bu sayılara ve sözleşme numarasına dayanır. Günler marketin yerel günüdür.
 */
export async function adsReport(ctx: ReportContext): Promise<ReportOutput> {
  const { db, market, t } = ctx;
  const rows = await db.$queryRaw<AdRow[]>`
    SELECT to_char(s."day", 'YYYY-MM-DD') AS day, s."campaignId" AS "campaignId",
      s."slot"::text AS slot, SUM(s."impressions")::int AS impressions, SUM(s."clicks")::int AS clicks
    FROM "AdDailyStat" s
    WHERE s."day" >= ${ctx.fromDay}::date AND s."day" <= ${ctx.toDay}::date
    GROUP BY s."day", s."campaignId", s."slot"
    ORDER BY s."day", s."campaignId", s."slot"`;
  const ids = [...new Set(rows.map((r) => r.campaignId))];
  const campaigns = new Map(
    (
      await db.adCampaign.findMany({
        where: { id: { in: ids } },
        select: { id: true, name: true, advertiser: true, payer: true, contractRef: true },
      })
    ).map((c) => [c.id, c]),
  );
  const c = (key: string) => t(`admin.financeReports.file.columns.${key as 'day'}`);
  const slotName = (slot: string) => t(`admin.ads.slots.${slot as 'HOME_TOP'}`);

  const summary = new Map<string, { impressions: number; clicks: number }>();
  const detail: CellValue[][] = rows.map((row) => {
    const campaign = campaigns.get(row.campaignId);
    const total = summary.get(row.campaignId) ?? { impressions: 0, clicks: 0 };
    total.impressions += row.impressions;
    total.clicks += row.clicks;
    summary.set(row.campaignId, total);
    return [
      row.day,
      campaign?.name ?? encodeId(market, row.campaignId),
      slotName(row.slot),
      row.impressions,
      row.clicks,
      rate(row.clicks, row.impressions),
    ];
  });

  const campaignColumns: Column[] = [
    { header: c('campaign'), type: 'text', width: 32 },
    { header: c('advertiser'), type: 'text', width: 28 },
    { header: c('payer'), type: 'text', width: 28 },
    { header: c('contract'), type: 'text', width: 18 },
    { header: c('impressions'), type: 'integer', width: 14 },
    { header: c('clicks'), type: 'integer', width: 12 },
    { header: c('ctr'), type: 'percent', width: 12 },
  ];
  // Adı olan kampanyalar ada göre; adı bulunamayanlar (silinmiş) sonda.
  const ordered = [...summary.entries()].sort(([a], [b]) => {
    const nameA = campaigns.get(a)?.name;
    const nameB = campaigns.get(b)?.name;
    if (nameA === undefined || nameB === undefined) {
      return nameA === nameB ? 0 : nameA === undefined ? 1 : -1;
    }
    return nameA.localeCompare(nameB, ctx.locale);
  });
  const totals = ordered.reduce(
    (sum, [, v]) => ({
      impressions: sum.impressions + v.impressions,
      clicks: sum.clicks + v.clicks,
    }),
    { impressions: 0, clicks: 0 },
  );
  const summarySheet: Sheet = {
    name: t('admin.financeReports.file.ads.summary'),
    columns: campaignColumns,
    rows: [
      ...ordered.map(([id, v]) => {
        const campaign = campaigns.get(id);
        return [
          campaign?.name ?? encodeId(market, id),
          campaign?.advertiser ?? null,
          campaign?.payer ?? null,
          campaign?.contractRef ?? null,
          v.impressions,
          v.clicks,
          rate(v.clicks, v.impressions),
        ];
      }),
      [
        t('admin.financeReports.file.total'),
        null,
        null,
        null,
        totals.impressions,
        totals.clicks,
        rate(totals.clicks, totals.impressions),
      ],
    ],
  };
  const detailSheet: Sheet = {
    name: t('admin.financeReports.file.ads.detail'),
    columns: [
      { header: c('day'), type: 'date', width: 12 },
      { header: c('campaign'), type: 'text', width: 32 },
      { header: c('slot'), type: 'text', width: 28 },
      { header: c('impressions'), type: 'integer', width: 14 },
      { header: c('clicks'), type: 'integer', width: 12 },
      { header: c('ctr'), type: 'percent', width: 12 },
    ],
    rows: detail,
  };
  return { sheets: [summarySheet, detailSheet], rowCount: ordered.length };
}
