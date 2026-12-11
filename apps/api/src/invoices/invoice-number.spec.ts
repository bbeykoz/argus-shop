import { describe, expect, it, vi } from 'vitest';
import { formatInvoiceNumber, nextInvoiceNumber, sequenceKey } from './invoice-number.js';

const TR = { prefix: 'ARG', yearly: true, digits: 9 };
const BG = { prefix: '', yearly: false, digits: 10 };

describe('fatura numarası', () => {
  it('TR e-Arşiv biçimi 16 karakter; BG 10 haneli; aralık dolunca hata', () => {
    expect(formatInvoiceNumber(TR, 2027, 1)).toBe('ARG2027000000001');
    expect(formatInvoiceNumber(TR, 2027, 1).length).toBe(16);
    expect(formatInvoiceNumber(BG, 2027, 42)).toBe('0000000042');
    expect(() => formatInvoiceNumber({ ...BG, digits: 6 }, 2027, 1_000_000)).toThrow(/doldu/);
    expect(sequenceKey(TR, 2027)).toBe('2027');
    expect(sequenceKey(BG, 2027)).toBe('ALL');
  });

  it('sayaç işlem içinde artırılır', async () => {
    const upsert = vi.fn(async (..._args: unknown[]) => ({ key: '2027', last: 7 }));
    const number = await nextInvoiceNumber({ invoiceSequence: { upsert } } as never, TR, 2027);
    expect(number).toBe('ARG2027000000007');
    expect(upsert).toHaveBeenCalledWith({
      where: { key: '2027' },
      create: { key: '2027', last: 1 },
      update: { last: { increment: 1 } },
    });
  });
});
