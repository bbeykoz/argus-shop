import { addMoney, applyBasisPoints, money, subtractMoney, type Money } from '@argus/types';
import type { CouponSource } from './coupons.js';
import type { FeeRule, PaymentsConfig } from './schema.js';

/** Kargo ücretini kim öder (ilanda satıcı seçer; varsayılan alıcı). */
export type ShippingPayer = 'BUYER' | 'SELLER';

export interface OrderQuoteInput {
  /** Ürün tutarı: ilan fiyatı veya kabul edilen teklif. */
  readonly item: Money;
  /** Kargo ücreti; elden teslimde sıfır. */
  readonly shipping: Money;
  readonly shippingPayer: ShippingPayer;
  /** Kategori yolu, kökten yaprağa anahtarlar (ör. `['fashion', 'fashion.shoes']`). */
  readonly categoryKeys: readonly string[];
  /** Aracılı işlem (hesap devri): `mediatedCategoryFees` kategori istisnasının üzerine yazılır. */
  readonly mediated?: boolean;
  /** Çoklu alım indirimi (ADR-0144): satıcı karşılar, kupon kalan fiyata uygulanır. */
  readonly multiBuyMinor?: number;
  /** Kupon indirimi (ADR-0119): ürün tutarından düşülür. */
  readonly discount?: { readonly source: CouponSource; readonly amountMinor: number };
}

/**
 * Sipariş tutar dökümü (ADR-0030). Alıcıya gösterilen `buyerTotal` tahsil edilen tutarın aynısıdır;
 * satıcıya gösterilen `sellerNet` cüzdanına geçecek tutardır. Hepsi aynı para birimindedir.
 */
export interface OrderQuote {
  /** Ürünün ödenen fiyatı; indirimler düşülmüş. İlk fiyat `item + discount + multiBuy`. */
  readonly item: Money;
  /** Çoklu alım indirimi (ADR-0144). */
  readonly multiBuy: Money;
  /** Kupon indirimi. */
  readonly discount: Money;
  readonly discountSource: CouponSource | null;
  readonly shipping: Money;
  readonly shippingPayer: ShippingPayer;
  readonly buyerServiceFee: Money;
  readonly buyerTotal: Money;
  readonly sellerCommission: Money;
  /** Satıcının ödediği kargo (kargo satıcıdansa `shipping`, değilse sıfır). */
  readonly sellerShipping: Money;
  readonly sellerNet: Money;
}

/**
 * Kategori yolundaki en yakın istisna, genel kuralın üzerine yazılır. Aracılı işlemde aynı
 * yolun aracılık istisnaları da (en yakını en son) uygulanır.
 */
export function feeRuleFor(
  payments: PaymentsConfig,
  categoryKeys: readonly string[],
  mediated = false,
): FeeRule {
  let rule: FeeRule = payments.fees;
  for (const key of categoryKeys) {
    const override = payments.categoryFees[key];
    if (override) rule = { ...rule, ...override };
  }
  if (!mediated) return rule;
  for (const key of categoryKeys) {
    const override = payments.mediatedCategoryFees[key];
    if (override) rule = { ...rule, ...override };
  }
  return rule;
}

/** Ücret tablosu: genel kural ve kategori istisnaları (aracısız ve aracılı). */
export type FeeTable = Pick<PaymentsConfig, 'fees' | 'categoryFees' | 'mediatedCategoryFees'>;

/**
 * Yönetim panelinden girilen istisna (Faz 6f, ADR-0042). `categoryKey` boşsa marketin genel
 * kuralı (yalnızca aracısız); verilmeyen alanlar yapılandırmadan gelir.
 */
export interface FeeOverride {
  readonly categoryKey: string | null;
  readonly mediated: boolean;
  readonly rule: Partial<FeeRule>;
}

/**
 * Yapılandırmadaki tabloya paneldeki istisnaları uygular: aynı anahtarda panel alanları
 * yapılandırmanın üzerine yazılır. Hesap sırası `feeRuleFor` ile aynı kalır.
 */
export function applyFeeOverrides(table: FeeTable, overrides: readonly FeeOverride[]): FeeTable {
  let fees = table.fees;
  const categoryFees = { ...table.categoryFees };
  const mediatedCategoryFees = { ...table.mediatedCategoryFees };
  for (const { categoryKey, mediated, rule } of overrides) {
    if (categoryKey === null) {
      if (!mediated) fees = { ...fees, ...rule };
      continue;
    }
    const target = mediated ? mediatedCategoryFees : categoryFees;
    target[categoryKey] = { ...target[categoryKey], ...rule };
  }
  return { fees, categoryFees, mediatedCategoryFees };
}

/** Ödeme ayarlarının ücret tablosu yerine verileni koyar. */
export function withFeeTable(payments: PaymentsConfig, table: FeeTable): PaymentsConfig {
  return { ...payments, ...table };
}

function clamp(value: Money, min: number, max: number | null): Money {
  const upper = max === null ? value.amountMinor : Math.min(value.amountMinor, max);
  return money(Math.max(min, upper), value.currency);
}

export class QuoteError extends RangeError {
  constructor(message: string) {
    super(message);
    this.name = 'QuoteError';
  }
}

/**
 * Tutar dökümünü hesaplar. Satıcının eline geçen tutar sıfır veya eksiye düşerse (ör. komisyon
 * alt sınırı ürün tutarını aşıyorsa) `QuoteError` atar: bu tutarla güvenli ödeme yapılamaz.
 */
export function quoteOrder(payments: PaymentsConfig, input: OrderQuoteInput): OrderQuote {
  const { shipping, shippingPayer } = input;
  const multiBuy = money(input.multiBuyMinor ?? 0, input.item.currency);
  if (multiBuy.amountMinor < 0) throw new QuoteError('İndirim eksi olamaz');
  // Kupon ve komisyon çoklu alım indiriminden sonraki fiyata bakar.
  const listed = subtractMoney(input.item, multiBuy);
  const discount = money(input.discount?.amountMinor ?? 0, listed.currency);
  if (discount.amountMinor < 0) throw new QuoteError('İndirim eksi olamaz');
  const item = subtractMoney(listed, discount);
  if (item.amountMinor <= 0) throw new QuoteError('Ürün tutarı sıfırdan büyük olmalı');
  if (shipping.amountMinor < 0) throw new QuoteError('Kargo ücreti eksi olamaz');
  if (item.currency !== shipping.currency) throw new QuoteError('Para birimleri uyuşmuyor');
  const rule = feeRuleFor(payments, input.categoryKeys, input.mediated);
  const zero = money(0, item.currency);

  // Argus kuponunda komisyon ilk fiyattan hesaplanır ve indirim ondan düşülür: satıcının eline
  // geçen değişmez. Mağaza kuponunda komisyon indirimli fiyattandır.
  const platform = input.discount?.source === 'PLATFORM';
  const commission = clamp(
    applyBasisPoints(platform ? listed : item, rule.sellerCommissionBps),
    rule.sellerCommissionMinMinor,
    rule.sellerCommissionMaxMinor,
  );
  const sellerCommission = platform ? subtractMoney(commission, discount) : commission;
  if (sellerCommission.amountMinor < 0) throw new QuoteError('İndirim komisyonu aşamaz');
  const buyerServiceFee = addMoney(
    applyBasisPoints(item, rule.buyerServiceFeeBps),
    money(rule.buyerServiceFeeFixedMinor, item.currency),
  );
  const buyerShipping = shippingPayer === 'BUYER' ? shipping : zero;
  const sellerShipping = shippingPayer === 'SELLER' ? shipping : zero;
  const sellerNet = subtractMoney(subtractMoney(item, sellerCommission), sellerShipping);
  if (sellerNet.amountMinor <= 0) {
    throw new QuoteError('Satıcıya kalan tutar sıfırdan büyük olmalı');
  }
  return {
    item,
    multiBuy,
    discount,
    discountSource: discount.amountMinor > 0 ? input.discount!.source : null,
    shipping,
    shippingPayer,
    buyerServiceFee,
    buyerTotal: addMoney(addMoney(item, buyerServiceFee), buyerShipping),
    sellerCommission,
    sellerShipping,
    sellerNet,
  };
}
