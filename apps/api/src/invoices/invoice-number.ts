import type { InvoicingConfig } from '@argus/config';
import type { Prisma } from '../generated/prisma/client.js';

/** Sayaç anahtarı: yıllık numarada yıl, değilse tek sayaç. */
export function sequenceKey(rule: InvoicingConfig['number'], year: number): string {
  return rule.yearly ? String(year) : 'ALL';
}

/** `ARG` + `2027` + `000000001` (TR e-Arşiv) veya `0000000001` (BG). */
export function formatInvoiceNumber(
  rule: InvoicingConfig['number'],
  year: number,
  sequence: number,
): string {
  const digits = String(sequence);
  if (digits.length > rule.digits) throw new Error('Fatura numarası aralığı doldu');
  return `${rule.prefix}${rule.yearly ? String(year) : ''}${digits.padStart(rule.digits, '0')}`;
}

/**
 * Sıradaki numara. Aynı işlemde (transaction) çağrılır: sayaç satırı işlem bitene kadar
 * kilitli kalır, işlem geri alınırsa numara da geri alınır; böylece numara kesintisizdir.
 */
export async function nextInvoiceNumber(
  tx: Prisma.TransactionClient,
  rule: InvoicingConfig['number'],
  year: number,
): Promise<string> {
  const key = sequenceKey(rule, year);
  const row = await tx.invoiceSequence.upsert({
    where: { key },
    create: { key, last: 1 },
    update: { last: { increment: 1 } },
  });
  return formatInvoiceNumber(rule, year, row.last);
}
