'use client';

import type { Carrier } from '@argus/config';
import { formatMoney } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { Alert, Card, Field, fieldAria, Input, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useState, useTransition, type ReactNode } from 'react';
import { IDLE, type FormState } from '@argus/bff';
import type { AddressBookView } from '../../lib/addresses';
import type { PlaceView } from '../../lib/listing-api';
import { parseQuantity } from '../../lib/digital';
import type { Fulfillment, QuoteResult } from '../../lib/orders';
import { createOrderAction, quoteOrderAction } from '../../server/actions/orders';
import { listPrice, type CouponView } from '../../lib/coupons';
import { CouponBox } from '../coupons/coupon-box';
import { FormAlert, SubmitButton } from '../form-parts';
import { CartMultiBuys } from '../multi-buy/cart-multi-buys';
import { AddressCard } from './address-card';
import { EscrowSteps } from './escrow-steps';

export interface CheckoutFormProps {
  /** Özet sütununun başındaki ürün satırı. */
  readonly product: ReactNode;
  readonly listingId: string;
  /** Seçilen beden veya renk (ADR-0138). */
  readonly variantId?: string;
  readonly offerId?: string;
  readonly locale: Locale;
  readonly idempotencyKey: string;
  readonly fulfillments: readonly Fulfillment[];
  readonly initial: { readonly fulfillment: Fulfillment; readonly quote: QuoteResult };
  /** Alıcının ve satıcının kuponları: tek dokunuşla uygulanır. */
  readonly coupons: readonly CouponView[];
  /** Alıcının kayıtlı adresleri. */
  readonly book: AddressBookView;
  /** Adres modelinin üst düzeyi (TR il, BG област). */
  readonly regions: readonly PlaceView[];
  /** Kapıda ödemede kullanılabilen firmalar (BG Econt/Speedy). */
  readonly codCarriers: readonly Carrier[];
  /** Kapora kuralları (araç, emlak; Faz 8h): randevu ve onay süreleri. */
  readonly deposit?: { readonly appointmentDays: number; readonly releaseHours: number };
}

/**
 * Güvenli Öde ödeme sayfası: teslim şekli, teslim adresi veya kargo ofisi, tutar dökümü. Geniş
 * ekranda iki sütun: solda seçimler, sağda ekranda kalan özet ve ödeme düğmesi (vitrin 2).
 * Tutar her seçimde API'den yeniden alınır; düğmedeki tutar tahsil edilecek tutardır.
 * Kart bilgisi burada sorulmaz: ödeme kuruluşunun sayfasında girilir.
 */
export function CheckoutForm(props: CheckoutFormProps) {
  const t = useTranslations('web.orders');
  const [fulfillment, setFulfillment] = useState<Fulfillment>(props.initial.fulfillment);
  const [quote, setQuote] = useState<QuoteResult>(props.initial.quote);
  const [quoteError, setQuoteError] = useState<string | undefined>();
  const [quoting, startQuote] = useTransition();
  const [quantity, setQuantity] = useState(1);
  const [quantityInput, setQuantityInput] = useState('1');
  const [coupon, setCoupon] = useState<string | null>(props.initial.quote.coupon?.code ?? null);
  const target = {
    listingId: props.listingId,
    variantId: props.variantId,
    offerId: props.offerId,
  };
  const [state, action] = useActionState(createOrderAction.bind(null, target), IDLE as FormState);
  const values = state.values ?? {};
  const cod = fulfillment === 'CASH_ON_DELIVERY';
  const digital = fulfillment === 'DIGITAL' ? quote.digital : null;
  const deposit = fulfillment === 'DEPOSIT' ? props.deposit : undefined;
  const needsAddress =
    fulfillment !== 'PICKUP' && fulfillment !== 'DIGITAL' && fulfillment !== 'DEPOSIT';
  const outOfStock = digital !== null && digital.maxQuantity < 1;
  const pointCarriers = cod
    ? quote.pointDelivery.carriers.filter((c) => props.codCarriers.includes(c))
    : quote.pointDelivery.carriers;
  const amounts = quote.amounts;
  const money = (m: Parameters<typeof formatMoney>[0]) => formatMoney(m, props.locale);

  // Kapıda ödeme ve kaporada kupon geçmez; başka teslim şekline dönülünce kod yeniden denenir.
  const couponable = (option: Fulfillment) => option !== 'CASH_ON_DELIVERY' && option !== 'DEPOSIT';
  const requote = (next: Fulfillment, nextQuantity: number, nextCoupon = coupon) => {
    startQuote(async () => {
      const result = await quoteOrderAction(
        target,
        next,
        nextQuantity,
        couponable(next) ? (nextCoupon ?? undefined) : undefined,
      );
      if (result.status === 'success' && result.data) {
        setQuote(result.data);
        setQuoteError(undefined);
      } else {
        setQuoteError(result.message);
      }
    });
  };

  const choose = (next: Fulfillment) => {
    setFulfillment(next);
    requote(next, quantity);
  };

  /** Adet değişince tutar API'den yeniden alınır (geçersiz girdide eski tutar kalır). */
  const changeQuantity = (raw: string) => {
    setQuantityInput(raw);
    const parsed = parseQuantity(raw, props.offerId ? 1 : quote.maxQuantity);
    if (parsed === null || parsed === quantity) return;
    setQuantity(parsed);
    requote(fulfillment, parsed);
  };

  // Tek fiyat teklifi tek adet içindir; adet seçimi yalnızca "Hemen Al"da.
  const maxQuantity = props.offerId ? 1 : quote.maxQuantity;
  const quantityField =
    maxQuantity > 1 ? (
      <Field
        id="checkout-quantity"
        label={t('checkout.digital.quantity')}
        hint={t('checkout.digital.quantityHint', { max: maxQuantity })}
        error={state.fields?.quantity}
        className="max-w-40"
      >
        <Input
          type="number"
          min={1}
          max={maxQuantity}
          step={1}
          inputMode="numeric"
          value={quantityInput}
          onChange={(e) => changeQuantity(e.target.value)}
          {...fieldAria(
            'checkout-quantity',
            state.fields?.quantity,
            t('checkout.digital.quantityHint', { max: maxQuantity }),
          )}
          data-testid="checkout-quantity"
        />
      </Field>
    ) : null;

  return (
    <form
      action={action}
      className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_23rem]"
      data-testid="checkout-form"
    >
      <input type="hidden" name="idempotencyKey" value={props.idempotencyKey} />
      <input type="hidden" name="fulfillment" value={fulfillment} />
      <input type="hidden" name="quantity" value={quantity} />
      {quote.coupon?.error === null ? (
        <input type="hidden" name="coupon" value={quote.coupon.code} />
      ) : null}

      <div className="flex min-w-0 flex-col gap-4">
        <Card className="flex flex-col gap-3">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-3 font-semibold">{t('checkout.fulfillment')}</legend>
            {props.fulfillments.map((option) => (
              <label
                key={option}
                className="flex cursor-pointer items-start gap-3 rounded-xl border-2 border-border p-3 text-sm transition-colors hover:border-input has-checked:border-trust has-checked:bg-trust/10"
              >
                <input
                  type="radio"
                  name="fulfillmentChoice"
                  value={option}
                  checked={fulfillment === option}
                  onChange={() => choose(option)}
                  className="mt-0.5 size-4 accent-trust"
                  data-testid={`fulfillment-${option}`}
                />
                <span className="flex flex-col">
                  <span className="font-medium">{t(`fulfillment.${option}`)}</span>
                  <span className="text-muted-foreground">{t(`fulfillmentHint.${option}`)}</span>
                </span>
              </label>
            ))}
          </fieldset>
        </Card>

        {!digital && quantityField ? (
          <Card className="flex flex-col gap-1" data-testid="checkout-store-stock">
            {quantityField}
            <p className="text-xs text-muted-foreground">{t('checkout.oneParcel')}</p>
          </Card>
        ) : null}

        {digital ? (
          <Card className="flex flex-col gap-3" data-testid="checkout-digital">
            <h2 className="font-semibold">{t('checkout.digital.title')}</h2>
            <p className="text-sm text-muted-foreground">
              {t(
                `checkout.digital.hint.${digital.delivery === 'ACCOUNT' && digital.mediated ? 'MEDIATED' : digital.delivery}`,
              )}
            </p>
            {digital.delivery !== 'ACCOUNT' ? (
              <p className="text-sm" data-testid="checkout-stock">
                {t('checkout.digital.stock', { count: digital.available })}
              </p>
            ) : null}
            {quantityField}
            {digital.delivery === 'MANUAL' ? (
              <Field
                id="checkout-buyer-note"
                label={t('checkout.digital.buyerNote')}
                hint={t('checkout.digital.buyerNoteHint')}
                error={state.fields?.buyerNote}
              >
                <Textarea
                  name="buyerNote"
                  rows={3}
                  minLength={2}
                  maxLength={500}
                  required
                  defaultValue={values.buyerNote}
                  {...fieldAria(
                    'checkout-buyer-note',
                    state.fields?.buyerNote,
                    t('checkout.digital.buyerNoteHint'),
                  )}
                  data-testid="checkout-buyer-note"
                />
              </Field>
            ) : null}
            {outOfStock ? (
              <Alert tone="warning" data-testid="checkout-out-of-stock">
                {t('checkout.digital.outOfStock')}
              </Alert>
            ) : null}
          </Card>
        ) : needsAddress ? (
          <AddressCard
            book={props.book}
            state={state}
            regions={props.regions}
            pointCarriers={quote.pointDelivery.enabled ? pointCarriers : []}
            postalCode={quote.postalCode}
          />
        ) : deposit ? (
          <Card className="flex flex-col gap-2 border-trust/40" data-testid="checkout-deposit">
            <h2 className="font-semibold text-trust">{t('checkout.deposit.title')}</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              <li>{t('checkout.deposit.appointment', { days: deposit.appointmentDays })}</li>
              <li>{t('checkout.deposit.release', { hours: deposit.releaseHours })}</li>
              <li>{t('checkout.deposit.withdraw')}</li>
              <li>{t('checkout.deposit.refund')}</li>
            </ul>
          </Card>
        ) : (
          <Alert tone="info">{t('checkout.pickupHint')}</Alert>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-6" data-testid="checkout-aside">
        <Card className="flex flex-col gap-3" aria-busy={quoting} data-testid="checkout-summary">
          <h2 className="font-semibold">{t('checkout.summary')}</h2>
          {props.product}
          {couponable(fulfillment) ? (
            <CouponBox
              outcome={quote.coupon}
              suggestions={props.coupons}
              locale={props.locale}
              pending={quoting}
              onApply={(code) => {
                setCoupon(code);
                requote(fulfillment, quantity, code);
              }}
            />
          ) : null}
          <CartMultiBuys multiBuys={quote.multiBuys} locale={props.locale} />
          <dl className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-1.5 border-t border-border pt-3 text-sm">
            {quantity > 1 ? (
              <>
                <dt>{t('amounts.quantity')}</dt>
                <dd className="text-right">{quantity}</dd>
              </>
            ) : null}
            <dt>{deposit ? t('amounts.deposit') : t('amounts.item')}</dt>
            <dd className="text-right">{money(listPrice(amounts))}</dd>
            {amounts.multiBuy.amountMinor > 0 ? (
              <>
                <dt className="text-trust">{t('amounts.multiBuy')}</dt>
                <dd
                  className="text-right font-semibold text-trust"
                  data-testid="checkout-multi-buy"
                >
                  −{money(amounts.multiBuy)}
                </dd>
              </>
            ) : null}
            {amounts.discount.amountMinor > 0 ? (
              <>
                <dt className="text-trust">{t('amounts.coupon')}</dt>
                <dd className="text-right font-semibold text-trust" data-testid="checkout-discount">
                  −{money(amounts.discount)}
                </dd>
              </>
            ) : null}
            {needsAddress ? (
              <>
                <dt>{t('amounts.shipping')}</dt>
                <dd className="text-right">
                  {amounts.shippingPayer === 'SELLER'
                    ? t('amounts.freeShipping')
                    : money(amounts.shipping)}
                </dd>
              </>
            ) : null}
            {amounts.buyerServiceFee.amountMinor > 0 ? (
              <>
                <dt>{t('amounts.serviceFee')}</dt>
                <dd className="text-right">{money(amounts.buyerServiceFee)}</dd>
              </>
            ) : null}
            <div className="col-span-2 grid grid-cols-subgrid items-baseline border-t border-border pt-2">
              <dt className="font-semibold">{t('amounts.total')}</dt>
              <dd
                className="text-right text-2xl font-extrabold tabular-nums text-price"
                data-testid="checkout-total"
              >
                {money(amounts.buyerTotal)}
              </dd>
            </div>
          </dl>
          <p className="text-xs text-muted-foreground">
            {cod
              ? t('checkout.codNote')
              : deposit
                ? t('checkout.deposit.escrowNote')
                : t('checkout.escrowNote')}
          </p>
        </Card>

        {quoteError ? <Alert tone="danger">{quoteError}</Alert> : null}
        {!quote.sellerReady ? <Alert tone="warning">{t('checkout.sellerNotReady')}</Alert> : null}
        <FormAlert state={state} />
        <SubmitButton
          variant="trust"
          size="lg"
          disabled={quoting || !quote.sellerReady || Boolean(quoteError) || outOfStock}
          data-testid="checkout-submit"
        >
          {cod ? t('checkout.placeCod') : t('checkout.pay', { amount: money(amounts.buyerTotal) })}
        </SubmitButton>
        {cod ? null : <EscrowSteps />}
        <p className="text-xs text-muted-foreground">{t('checkout.cardNote')}</p>
      </div>
    </form>
  );
}
