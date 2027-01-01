import { addMoney, applyBasisPoints, money, type Fulfillment, type Money } from '@argus/types';
import type { OrderQuote } from './fees.js';
import type { DepositConfig, MarketConfig } from './schema.js';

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
    multiBuy: zero,
    discount: zero,
    discountSource: null,
    shipping: zero,
    shippingPayer: 'BUYER',
    buyerServiceFee,
    buyerTotal: addMoney(amount, buyerServiceFee),
    sellerCommission: zero,
    sellerShipping: zero,
    sellerNet: amount,
  };
}

/**
 * Ödeme sayfasındaki teslim seçenekleri (web ve mobil, ADR-0085): ilanın teslim şekilleri;
 * kapıda ödeme markette açıksa kargolu ilanlarda (CLAUDE.md 6.3). Dijital ilan yalnızca platform
 * üzerinden teslim edilir. Kapora kategorisinde (araç, emlak; ADR-0060) yalnızca kapora, o da
 * satıcı girdiyse.
 */
export function checkoutFulfillments(
  listing: {
    readonly delivery: readonly string[];
    readonly deposit: unknown;
    readonly categoryKeys: readonly string[];
  },
  config: Pick<MarketConfig, 'cashOnDelivery' | 'deposit'>,
): Fulfillment[] {
  if (isDepositCategory(config.deposit, listing.categoryKeys)) {
    return listing.deposit ? ['DEPOSIT'] : [];
  }
  const { delivery } = listing;
  if (delivery.includes('DIGITAL')) return ['DIGITAL'];
  const result: Fulfillment[] = [];
  if (delivery.includes('SHIPPING')) result.push('SHIPPING');
  if (delivery.includes('PICKUP')) result.push('PICKUP');
  if (config.cashOnDelivery.enabled && delivery.includes('SHIPPING')) {
    result.push('CASH_ON_DELIVERY');
  }
  return result;
}
