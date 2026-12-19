import { getMarketConfig } from '@argus/config';
import { randomUUID } from 'expo-crypto';
import { router } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PublicListing } from './api/listing-types';
import type { CheckoutStart, Fulfillment, OrderSummary } from './api/order-types';
import {
  addressBody,
  canSafePay,
  effectiveAddress,
  EMPTY_ADDRESS,
  KYC_REQUIRED,
  listingFulfillments,
  needsAddress,
  pointCarriers,
  type AddressDraft,
  type QuoteResult,
} from './checkout';
import { formErrors, NO_ERRORS, type FormErrors } from './form';
import { safeRedirectUrl } from './orders';
import { usePreferences } from './preferences';
import { useSession } from './session';

const LISTING_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OFFER_ID = /^[a-z]{2}_[0-9a-f-]{36}$/;

/** Parametre geçerliyse değeri, değilse `null`. */
export function checkoutParams(listing: unknown, offer: unknown) {
  const listingId = typeof listing === 'string' && LISTING_ID.test(listing) ? listing : null;
  const offerId = typeof offer === 'string' && OFFER_ID.test(offer) ? offer : undefined;
  return { listingId, offerId };
}

type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string; readonly code?: string }
  | {
      readonly status: 'ready';
      readonly listing: PublicListing;
      readonly fulfillments: readonly Fulfillment[];
    };

interface CreatedOrder {
  readonly order: OrderSummary;
  readonly checkout: CheckoutStart | null;
}

/**
 * Ödeme ekranının durumu (ADR-0076): ilan, teslim seçenekleri, tutar dökümü ve sipariş açma.
 * Tutar her teslim şekli değişiminde API'den yeniden alınır. Sipariş tek bir `Idempotency-Key`
 * ile açılır: ağ kesilip yeniden denenirse ikinci sipariş açılmaz (hatada API anahtarı siler).
 * Ödeme kuruluşunun sayfası uygulama içi tarayıcıda açılır; kapanınca sipariş ekranına geçilir.
 */
export function useCheckout(listingId: string, offerId: string | undefined) {
  const { t } = useTranslation();
  const { api, me } = useSession();
  const { market, suggestedMarket } = usePreferences();
  const current = market ?? suggestedMarket;
  const config = getMarketConfig(current);
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [fulfillment, setFulfillment] = useState<Fulfillment | null>(null);
  const [quote, setQuote] = useState<QuoteResult | null>(null);
  const [quoteError, setQuoteError] = useState<{ message: string; code: string } | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [address, setAddress] = useState<AddressDraft>(EMPTY_ADDRESS);
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const key = useRef(randomUUID());
  const alive = useRef(true);
  const quoteSeq = useRef(0);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const requote = useCallback(
    async (next: Fulfillment) => {
      const seq = ++quoteSeq.current;
      setQuoting(true);
      const result = await api.request<QuoteResult>('/v1/orders/quote', {
        method: 'POST',
        body: { listingId, fulfillment: next, ...(offerId ? { offerId } : {}) },
      });
      // Hızlı seçimlerde yalnızca son isteğin yanıtı geçerli.
      if (!alive.current || seq !== quoteSeq.current) return;
      setQuoting(false);
      if (result.ok) {
        setQuote(result.data);
        setQuoteError(null);
      } else {
        setQuoteError({ message: result.error.message, code: result.error.code });
      }
    },
    [api, listingId, offerId],
  );

  const fetchListing = useCallback(async () => {
    setLoad({ status: 'loading' });
    const result = await api.request<PublicListing>(
      `/v1/listings/${encodeURIComponent(listingId)}`,
      { auth: false },
    );
    if (!alive.current) return;
    if (!result.ok) {
      setLoad({ status: 'error', message: result.error.message, code: result.error.code });
      return;
    }
    const listing = result.data;
    setLoad({ status: 'ready', listing, fulfillments: listingFulfillments(listing, config) });
  }, [api, config, listingId]);

  useEffect(() => {
    void fetchListing();
  }, [fetchListing]);

  // Satın alma izni her çizimde: oturum bilgisi ilandan sonra gelebilir.
  const listing = load.status === 'ready' ? load.listing : null;
  const allowed =
    listing !== null &&
    me !== null &&
    canSafePay({
      safePayment: listing.safePayment,
      status: listing.status,
      paymentsEnabled: config.payments.enabled,
      listingMarket: current,
      viewerMarket: me.market,
      isOwner: me.id === listing.seller.id,
    });
  const first = load.status === 'ready' ? load.fulfillments[0] : undefined;

  // İlk teslim şekli seçilir ve tutarı alınır (izin ve seçenek belli olunca bir kez).
  useEffect(() => {
    if (allowed && first && fulfillment === null) {
      setFulfillment(first);
      void requote(first);
    }
  }, [allowed, first, fulfillment, requote]);

  const choose = (next: Fulfillment) => {
    if (next === fulfillment) return;
    setFulfillment(next);
    setErrors(NO_ERRORS);
    void requote(next);
  };

  const update = (patch: Partial<AddressDraft>) => {
    setAddress((draft) => ({ ...draft, ...patch }));
  };

  const carriers = quote
    ? pointCarriers(quote, fulfillment === 'CASH_ON_DELIVERY', config.cashOnDelivery.carriers)
    : [];
  const shown = effectiveAddress(address, carriers);

  /** Siparişi açar; kartla ödemede kuruluşun sayfası, ardından sipariş ekranı. */
  const submit = async () => {
    if (!fulfillment || submitting) return;
    setSubmitting(true);
    setErrors(NO_ERRORS);
    setErrorCode(null);
    const result = await api.request<CreatedOrder>('/v1/orders', {
      method: 'POST',
      headers: { 'Idempotency-Key': key.current },
      body: {
        listingId,
        fulfillment,
        ...(offerId ? { offerId } : {}),
        ...(needsAddress(fulfillment) ? { address: addressBody(shown) } : {}),
      },
    });
    if (!alive.current) return;
    if (!result.ok) {
      setSubmitting(false);
      setErrors(formErrors(result.error, t));
      setErrorCode(result.error.code);
      return;
    }
    const { order, checkout } = result.data;
    const url = checkout ? safeRedirectUrl(checkout.redirectUrl) : null;
    if (url) await openBrowserAsync(url);
    if (!alive.current) return;
    setSubmitting(false);
    router.replace({ pathname: '/order/[id]', params: { id: order.id } });
  };

  return {
    load,
    allowed,
    fulfillment,
    quote,
    quoteError,
    quoting,
    /** Ekrandaki adres: ofis seçilemiyorsa adres formu, firma geçerli olan. */
    address: shown,
    carriers,
    errors,
    submitting,
    /** Telefon doğrulaması gerekiyor (KYC 1): tutar veya sipariş isteği reddedildi. */
    needsVerify: errorCode === KYC_REQUIRED || quoteError?.code === KYC_REQUIRED,
    reload: fetchListing,
    choose,
    update,
    submit,
  };
}
