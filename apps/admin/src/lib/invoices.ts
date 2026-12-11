import type { Money } from '@argus/types';

/** Komisyon faturaları (FINANCE, Faz 8d, ADR-0055). */
export const INVOICE_STATUSES = ['PENDING', 'ISSUED', 'FAILED', 'CANCELLED'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export interface AdminInvoice {
  readonly id: string;
  readonly number: string;
  readonly period: string;
  readonly status: InvoiceStatus;
  readonly net: Money;
  readonly vat: Money;
  readonly gross: Money;
  readonly issuedAt: string | null;
  readonly cancelledAt: string | null;
  readonly sellerId: string;
  readonly recipientName: string;
  readonly business: boolean;
  readonly error: string | null;
  readonly cancelNote: string | null;
}

export interface InvoicePage {
  readonly items: readonly AdminInvoice[];
  readonly hasMore: boolean;
}

const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;

export const isPeriodValue = (value: unknown): value is string =>
  typeof value === 'string' && PERIOD.test(value);

/** Liste filtresi adres satırından; geçersiz değer yok sayılır. */
export function invoiceFilter(query: Record<string, string | string[] | undefined>): {
  readonly status?: InvoiceStatus;
  readonly period?: string;
} {
  const status = INVOICE_STATUSES.find((s) => s === query.status);
  return {
    ...(status ? { status } : {}),
    ...(isPeriodValue(query.period) ? { period: query.period } : {}),
  };
}

/** API sorgu dizesi (sayfa dahil). */
export function invoiceQuery(filter: ReturnType<typeof invoiceFilter>, page: number): string {
  const params = new URLSearchParams();
  if (filter.status) params.set('status', filter.status);
  if (filter.period) params.set('period', filter.period);
  if (page > 0) params.set('page', String(page));
  const query = params.toString();
  return query ? `?${query}` : '';
}

/** `2027-01` → `01.2027`. */
export function periodText(period: string): string {
  const [year, month] = period.split('-');
  return month && year ? `${month}.${year}` : period;
}

/** Varsayılan çalıştırma dönemi: bir önceki ay (`YYYY-MM`, yerel takvim). */
export function previousMonth(today: string): string {
  const [year, month] = today.split('-').map(Number) as [number, number];
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`;
}
