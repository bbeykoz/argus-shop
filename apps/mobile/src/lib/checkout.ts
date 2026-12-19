import { isDepositCategory, localizedUrl, type Carrier, type MarketConfig } from '@argus/config';
import type { Locale } from '@argus/types';
import type { PublicListing } from './api/listing-types';
import type { Fulfillment, OrderAmounts } from './api/order-types';

/**
 * Güvenli Öde ile satın alma (ADR-0076). Web `lib/listing-seo.ts#canSafePay` ve
 * `lib/orders.ts#checkoutFulfillments` ile aynı kurallar; uygulama kargo, elden teslim ve kapıda
 * ödemeyi kendisi alır, dijital teslim ve kapora sitede tamamlanır.
 */

/** `POST /v1/orders/quote` yanıtı. */
export interface QuoteResult {
  readonly amounts: OrderAmounts;
  readonly sellerReady: boolean;
  readonly pointDelivery: { readonly enabled: boolean; readonly carriers: readonly Carrier[] };
  readonly postalCode: { readonly pattern: string; readonly required: boolean };
  readonly digital: unknown;
}

/** "Güvenli Öde": satıcı istemiş, ödeme açık, aynı market, kendi ilanı değil. */
export function canSafePay(input: {
  readonly safePayment: boolean;
  readonly status: string;
  readonly paymentsEnabled: boolean;
  readonly listingMarket: string;
  readonly viewerMarket: string;
  readonly isOwner: boolean;
}): boolean {
  return (
    input.safePayment &&
    input.status === 'ACTIVE' &&
    input.paymentsEnabled &&
    input.listingMarket === input.viewerMarket &&
    !input.isOwner
  );
}

/**
 * İlanın teslim seçenekleri: kapora kategorisinde yalnızca kapora (satıcı girdiyse); dijital
 * ilanda dijital teslim; kapıda ödeme markette açıksa kargolu ilanlarda.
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

/** Herkese açık ilandan teslim seçenekleri (kategori anahtarları yoldan). */
export function listingFulfillments(
  listing: Pick<PublicListing, 'delivery' | 'deposit' | 'category'>,
  config: Pick<MarketConfig, 'cashOnDelivery' | 'deposit'>,
): Fulfillment[] {
  return checkoutFulfillments(
    {
      delivery: listing.delivery ?? [],
      deposit: listing.deposit,
      categoryKeys: listing.category.path.flatMap((p) => (p.key ? [p.key] : [])),
    },
    config,
  );
}

const APP_FULFILLMENTS: readonly Fulfillment[] = ['SHIPPING', 'PICKUP', 'CASH_ON_DELIVERY'];

/** Uygulamada tamamlanabilir mi (dijital teslim ve kapora sitede). */
export function inApp(fulfillments: readonly Fulfillment[]): boolean {
  return fulfillments.length > 0 && fulfillments.every((f) => APP_FULFILLMENTS.includes(f));
}

/** Teslim adresi veya kargo ofisi gerekir (kargo ve kapıda ödeme). */
export function needsAddress(fulfillment: Fulfillment): boolean {
  return fulfillment === 'SHIPPING' || fulfillment === 'CASH_ON_DELIVERY';
}

/** Ofis/dolap teslimi seçilebilen firmalar; kapıda ödemede yalnızca kapıda ödeme firmaları. */
export function pointCarriers(
  quote: QuoteResult,
  cod: boolean,
  codCarriers: readonly Carrier[],
): readonly Carrier[] {
  if (!quote.pointDelivery.enabled) return [];
  return cod
    ? quote.pointDelivery.carriers.filter((c) => codCarriers.includes(c))
    : quote.pointDelivery.carriers;
}

export interface AddressDraft {
  readonly kind: 'ADDRESS' | 'POINT';
  readonly fullName: string;
  readonly phone: string;
  readonly place: { readonly id: string; readonly name: string } | null;
  readonly neighborhood: string;
  readonly line: string;
  readonly postalCode: string;
  readonly carrier: Carrier | null;
  readonly pointCode: string;
}

export const EMPTY_ADDRESS: AddressDraft = {
  kind: 'ADDRESS',
  fullName: '',
  phone: '',
  place: null,
  neighborhood: '',
  line: '',
  postalCode: '',
  carrier: null,
  pointCode: '',
};

/**
 * Gönderilecek adres türü: ofis/dolap seçilemiyorsa (ör. teslim şekli değişti) adrese teslim;
 * firma listede yoksa ilk firma.
 */
export function effectiveAddress(draft: AddressDraft, carriers: readonly Carrier[]): AddressDraft {
  if (draft.kind !== 'POINT') return draft;
  if (carriers.length === 0) return { ...draft, kind: 'ADDRESS' };
  if (draft.carrier && carriers.includes(draft.carrier)) return draft;
  return { ...draft, carrier: carriers[0] ?? null };
}

/** API gövdesindeki adres: boş alanlar gönderilmez (doğrulama API'de). */
export function addressBody(draft: AddressDraft): Record<string, string> {
  const pick = (entries: readonly (readonly [string, string | null | undefined])[]) => {
    const body: Record<string, string> = { kind: draft.kind };
    for (const [key, value] of entries) {
      const trimmed = value?.trim();
      if (trimmed) body[key] = trimmed;
    }
    return body;
  };
  return draft.kind === 'POINT'
    ? pick([
        ['fullName', draft.fullName],
        ['phone', draft.phone],
        ['carrier', draft.carrier],
        ['pointCode', draft.pointCode],
      ])
    : pick([
        ['fullName', draft.fullName],
        ['phone', draft.phone],
        ['placeId', draft.place?.id],
        ['neighborhood', draft.neighborhood],
        ['line', draft.line],
        ['postalCode', draft.postalCode],
      ]);
}

/** Dijital teslim ve kapora için sitedeki satın alma sayfası (kabul edilen teklifle). */
export function siteBuyUrl(
  baseUrl: string,
  locale: Locale,
  listingId: string,
  offerId?: string,
): string {
  const url = new URL(localizedUrl(baseUrl, locale, 'buy', undefined, { listingId }));
  if (offerId) url.searchParams.set('offer', offerId);
  return url.href;
}

/** Ödeme sayfasına gelmeden telefon doğrulaması isteyen hata. */
export const KYC_REQUIRED = 'kyc.errors.levelRequired';
