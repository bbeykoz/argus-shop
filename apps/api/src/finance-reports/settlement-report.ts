import type { PaymentProvider, SettlementRecord } from '../payments/payment.provider.js';
import { localSettlementRecords } from '../payments/settlement-records.js';
import { periodBounds, type ReportContext, type ReportOutput } from './report-context.js';
import type { CellValue } from './xlsx.js';

export type SettlementMatch =
  'MATCHED' | 'AMOUNT_MISMATCH' | 'MISSING_AT_PROVIDER' | 'MISSING_LOCALLY';

export interface SettlementLine {
  readonly entity: SettlementRecord['entity'];
  readonly reference: string;
  readonly ours: number | null;
  readonly theirs: number | null;
  readonly status: SettlementMatch;
}

const keyOf = (r: SettlementRecord) => `${r.entity}:${r.reference}`;
const ENTITY_ORDER: Record<SettlementRecord['entity'], number> = {
  charge: 0,
  approve: 1,
  refund: 2,
  payout: 3,
};

/** Yerel kayıtlar ile kuruluş raporunu eşleştirir; eşleşenler dahil tüm satırlar. */
export function compareSettlement(
  ours: readonly SettlementRecord[],
  theirs: readonly SettlementRecord[],
): SettlementLine[] {
  const local = new Map(ours.map((r) => [keyOf(r), r]));
  const remote = new Map(theirs.map((r) => [keyOf(r), r]));
  const lines: SettlementLine[] = [];
  for (const [key, record] of local) {
    const other = remote.get(key);
    lines.push({
      entity: record.entity,
      reference: record.reference,
      ours: record.amountMinor,
      theirs: other?.amountMinor ?? null,
      status: !other
        ? 'MISSING_AT_PROVIDER'
        : other.amountMinor === record.amountMinor && other.currency === record.currency
          ? 'MATCHED'
          : 'AMOUNT_MISMATCH',
    });
  }
  for (const [key, record] of remote) {
    if (local.has(key)) continue;
    lines.push({
      entity: record.entity,
      reference: record.reference,
      ours: null,
      theirs: record.amountMinor,
      status: 'MISSING_LOCALLY',
    });
  }
  return lines.sort(
    (a, b) =>
      Number(a.status === 'MATCHED') - Number(b.status === 'MATCHED') ||
      ENTITY_ORDER[a.entity] - ENTITY_ORDER[b.entity] ||
      a.reference.localeCompare(b.reference),
  );
}

/**
 * Ödeme kuruluşu raporu dışa aktarımı (ADR-0054): dönemdeki kuruluş kayıtları yerel kayıtlarla
 * yan yana; farklar üstte. Günlük mutabakatla aynı eşleştirme kuralı (ADR-0034).
 */
export async function settlementReport(
  ctx: ReportContext,
  provider: PaymentProvider,
): Promise<ReportOutput> {
  const { from, to } = periodBounds(ctx);
  const [ours, theirs] = await Promise.all([
    localSettlementRecords(ctx.db, from, to),
    provider.settlementReport({ market: ctx.market, from, to }),
  ]);
  const lines = compareSettlement(ours, theirs);
  const { t } = ctx;
  const c = (key: string) => t(`admin.financeReports.file.columns.${key as 'day'}`);
  const rows: CellValue[][] = lines.map((line) => [
    t(`admin.financeReports.file.entity.${line.entity}`),
    line.reference,
    line.ours,
    line.theirs,
    line.ours !== null && line.theirs !== null ? line.theirs - line.ours : null,
    t(`admin.financeReports.file.match.${line.status}`),
  ]);
  const count = (status: SettlementMatch) => lines.filter((l) => l.status === status).length;
  return {
    sheets: [
      {
        name: t('admin.financeReports.file.settlement.records'),
        columns: [
          { header: c('entity'), type: 'text', width: 20 },
          { header: c('reference'), type: 'text', width: 40 },
          { header: c('localAmount'), type: 'money', width: 18 },
          { header: c('providerAmount'), type: 'money', width: 18 },
          { header: c('difference'), type: 'money', width: 16 },
          { header: c('status'), type: 'text', width: 28 },
        ],
        rows,
      },
      {
        name: t('admin.financeReports.file.settlement.summary'),
        columns: [
          { header: c('status'), type: 'text', width: 32 },
          { header: c('records'), type: 'integer', width: 12 },
        ],
        rows: (
          ['MATCHED', 'AMOUNT_MISMATCH', 'MISSING_AT_PROVIDER', 'MISSING_LOCALLY'] as const
        ).map((status) => [t(`admin.financeReports.file.match.${status}`), count(status)]),
      },
    ],
    rowCount: lines.length,
  };
}
