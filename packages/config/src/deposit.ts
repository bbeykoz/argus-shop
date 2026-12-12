import { addMoney, applyBasisPoints, money, type Money } from '@argus/types';
import type { OrderQuote } from './fees.js';
import type { DepositConfig } from './schema.js';

/** Kategori yolu (kökten yaprağa anahtarlar) kapora kategorilerinden birine giriyor mu? */
export function isDepositCategory(
  deposit: Pick<DepositConfig, 'enabled' | 'categories'>,
  categoryKeys: readonly string[],
): boolean {
  return deposit.enabled && categoryKeys.some((key) => deposit.categories.includes(key));
}

/** Kapora tutarının alabileceği aralık (alt birim, iki ucu dahil). */
export interface DepositBounds {
  readonly minMinor: number;
  readonly maxMinor: number;
}

/**
 * İlan fiyatına göre kapora aralığı: oran sınırları mutlak sınırlarla kesilir (çok yüksek
 * fiyatta alt sınır da mutlak üst sınıra iner). Fiyat çok düşükse (mutlak alt sınır oranın
 * üst sınırını aşıyorsa) `null`: bu fiyatla kapora alınamaz.
 */
export function depositBounds(deposit: DepositConfig, price: Money): DepositBounds | null {
  const low = Math.min(
    deposit.maxMinor,
    Math.max(deposit.minMinor, applyBasisPoints(price, deposit.minBps).amountMinor),
  );
  const high = Math.min(deposit.maxMinor, applyBasisPoints(price, deposit.maxBps).amountMinor);
  return low <= high ? { minMinor: low, maxMinor: high } : null;
}

/**
 * Kapora sipariş dökümü (ADR-0060): satıcıdan komisyon alınmaz, alıcı sabit hizmet bedeli
 * öder. Kargo yoktur. Satıcının eline geçecek tutar kaporanın tamamıdır.
 */
export function quoteDeposit(deposit: DepositConfig, amount: Money): OrderQuote {
  const zero = money(0, amount.currency);
  const buyerServiceFee = money(deposit.buyerFeeMinor, amount.currency);
  return {
    item: amount,
    shipping: zero,
    shippingPayer: 'BUYER',
    buyerServiceFee,
    buyerTotal: addMoney(amount, buyerServiceFee),
    sellerCommission: zero,
    sellerShipping: zero,
    sellerNet: amount,
  };
}
