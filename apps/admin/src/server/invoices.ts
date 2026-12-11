import type { Market } from '@argus/types';
import { invoiceQuery, type invoiceFilter, type InvoicePage } from '../lib/invoices';
import { api, type ApiResult } from './api';
import { adminPath } from './moderation';

/** Fatura listesi (FINANCE, ADR-0055). */
export function loadInvoices(
  market: Market,
  filter: ReturnType<typeof invoiceFilter>,
  page: number,
): Promise<ApiResult<InvoicePage>> {
  return api<InvoicePage>(adminPath(market, `/invoices${invoiceQuery(filter, page)}`));
}
