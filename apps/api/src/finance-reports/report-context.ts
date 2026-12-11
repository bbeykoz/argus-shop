import type { Translator } from '@argus/i18n';
import type { Locale, Market } from '@argus/types';
import { addDays } from '../finance/finance-dashboard.service.js';
import type { Database } from '../infra/database-router.js';
import { startOfLocalDay } from '../orders/deadlines.js';
import type { Sheet } from './xlsx.js';

/** Rapor üreticilerinin ortak girdisi (ADR-0054). Günler marketin yerel takvim günüdür. */
export interface ReportContext {
  readonly db: Database;
  readonly market: Market;
  readonly locale: Locale;
  readonly t: Translator;
  /** `yyyy-aa-gg`, ikisi de dahil */
  readonly fromDay: string;
  readonly toDay: string;
  readonly timeZone: string;
}

export interface ReportOutput {
  readonly sheets: readonly Sheet[];
  /** Ana sayfadaki veri satırı sayısı (listede gösterilir). */
  readonly rowCount: number;
}

/** Yerel günün başlangıcı (UTC anı); öğlen UTC ±12 saat dilimlerinde aynı yerel gündedir. */
export function dayStart(day: string, timeZone: string): Date {
  return startOfLocalDay(new Date(`${day}T12:00:00Z`), timeZone);
}

/** [başlangıç, bitiş) UTC aralığı: `fromDay` başı ile `toDay` ertesi günün başı. */
export function periodBounds(ctx: Pick<ReportContext, 'fromDay' | 'toDay' | 'timeZone'>) {
  return {
    from: dayStart(ctx.fromDay, ctx.timeZone),
    to: dayStart(addDays(ctx.toDay, 1), ctx.timeZone),
  };
}

/**
 * KDV dahil tutarı net ve KDV olarak ayırır (alt birim, yarım yukarı yuvarlama). Net + KDV her
 * zaman brüte eşittir.
 */
export function vatSplit(gross: bigint, vatRateBps: number): { net: bigint; vat: bigint } {
  const base = 10_000n + BigInt(vatRateBps);
  const scaled = gross * 10_000n;
  const net =
    gross >= 0n ? (scaled * 2n + base) / (base * 2n) : -((-scaled * 2n + base) / (base * 2n));
  return { net, vat: gross - net };
}

/** Satır içindeki tutarlar: `bigint` → güvenli sayı (xlsx hücresi). */
export function minor(value: bigint | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const number = Number(value);
  if (!Number.isSafeInteger(number)) throw new RangeError(`Tutar çok büyük: ${value}`);
  return number;
}

/** Listeyi parçalara böler (büyük `IN` sorgularını sınırlamak için). */
export function chunks<T>(items: readonly T[], size = 1_000): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
