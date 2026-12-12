import { decodeId, type Market } from '@argus/types';

/** Finans raporları (API `FinanceReportsController`, ADR-0054). */
export const REPORT_KINDS = ['COMMISSION', 'SETTLEMENT', 'ADS', 'DAC7'] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];
export type ReportStatus = 'PENDING' | 'DONE' | 'FAILED' | 'EXPIRED';

export interface ReportItem {
  readonly id: string;
  readonly kind: ReportKind;
  readonly status: ReportStatus;
  readonly from: string;
  readonly to: string;
  readonly rowCount: number | null;
  readonly error: string | null;
  readonly createdAt: string;
  readonly completedAt: string | null;
  readonly expiresAt: string | null;
}

export interface ReportPage {
  readonly items: readonly ReportItem[];
  readonly hasMore: boolean;
  readonly kinds: readonly ReportKind[];
}

export type ReportRequest =
  | {
      readonly kind: 'COMMISSION' | 'SETTLEMENT' | 'ADS';
      readonly from?: string;
      readonly to?: string;
    }
  | { readonly kind: 'DAC7'; readonly year: number };

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Rapor formu: tür ve dönem. Tarih biçimi burada denetlenir; dönem kuralları (en çok 366 gün,
 * kuruluş raporu 31 gün, DAC7 yılı) API'de.
 */
export function parseReportForm(
  form: FormData,
):
  | { readonly ok: true; readonly request: ReportRequest }
  | { readonly ok: false; readonly field: 'kind' | 'from' | 'to' | 'year' } {
  const kind = REPORT_KINDS.find((k) => k === form.get('kind'));
  if (!kind) return { ok: false, field: 'kind' };
  if (kind === 'DAC7') {
    const year = Number(form.get('year'));
    return Number.isInteger(year) && year >= 2000 && year <= 2100
      ? { ok: true, request: { kind, year } }
      : { ok: false, field: 'year' };
  }
  const request: { kind: typeof kind; from?: string; to?: string } = { kind };
  for (const field of ['from', 'to'] as const) {
    const value = String(form.get(field) ?? '').trim();
    if (!value) continue;
    if (!ISO_DAY.test(value)) return { ok: false, field };
    request[field] = value;
  }
  return { ok: true, request };
}

export function isReportOf(id: string, market: Market): boolean {
  return decodeId(id)?.market === market;
}

/** Hazırlanan rapor varsa sayfa kendiliğinden yenilenir. */
export function hasPending(items: readonly ReportItem[]): boolean {
  return items.some((item) => item.status === 'PENDING');
}
