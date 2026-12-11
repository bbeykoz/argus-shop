import { describe, expect, it } from 'vitest';
import {
  maxWithdrawal,
  periodText,
  transactionKind,
  withdrawalTone,
  type WalletSummary,
} from './wallet';

const TRY = (amountMinor: number) => ({ amountMinor, currency: 'TRY' as const });
const wallet = (available: number): WalletSummary => ({
  available: TRY(available),
  debt: TRY(0),
  blocked: TRY(0),
  pending: TRY(0),
  minWithdrawal: TRY(10_000),
  fee: TRY(500),
  payoutReady: true,
});

describe('cüzdan', () => {
  it('defter türü etiketi', () => {
    expect(transactionKind('order.approved')).toBe('sale');
    expect(transactionKind('order.autoApproved')).toBe('sale');
    expect(transactionKind('order.handedOver')).toBe('sale');
    expect(transactionKind('order.codCollected')).toBe('codCommission');
    expect(transactionKind('withdrawal.requested')).toBe('withdrawal');
    expect(transactionKind('withdrawal.reversed')).toBe('withdrawalReturned');
    expect(transactionKind('payment.lateHold')).toBe('other');
  });

  it('çekilebilecek en yüksek tutar ücreti düşer, alt sınırın altında sıfır', () => {
    expect(maxWithdrawal(wallet(118_797))).toBe(118_297);
    expect(maxWithdrawal(wallet(10_499))).toBe(0);
    expect(maxWithdrawal(wallet(10_500))).toBe(10_000);
  });

  it('çekim durumu rengi', () => {
    expect(withdrawalTone('PAID')).toBe('trust');
    expect(withdrawalTone('REVIEW')).toBe('accent');
    expect(withdrawalTone('PENDING')).toBe('primary');
    expect(withdrawalTone('REJECTED')).toBe('neutral');
  });
});

describe('fatura dönemi', () => {
  it('YYYY-MM gösterimi', () => {
    expect(periodText('2027-01')).toBe('01.2027');
    expect(periodText('bozuk')).toBe('bozuk');
  });
});
