'use client';

import type { Carrier } from '@argus/config';
import { formatMoney } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { Alert, Card, Field, fieldAria, Input, Select, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useState, useTransition, type InputHTMLAttributes } from 'react';
import { IDLE, type FormState } from '@argus/bff';
import type { PlaceView } from '../../lib/listing-api';
import { parseQuantity } from '../../lib/digital';
import type { Fulfillment, QuoteResult } from '../../lib/orders';
import { placeChildrenAction } from '../../server/actions/listings';
import { createOrderAction, quoteOrderAction } from '../../server/actions/orders';
import { FormAlert, SubmitButton } from '../form-parts';

export interface CheckoutFormProps {
  readonly listingId: string;
  readonly offerId?: string;
  readonly locale: Locale;
  readonly idempotencyKey: string;
  readonly fulfillments: readonly Fulfillment[];
  readonly initial: { readonly fulfillment: Fulfillment; readonly quote: QuoteResult };
  /** Adres modelinin üst düzeyi (TR il, BG област). */
  readonly regions: readonly PlaceView[];
  /** Kapıda ödemede kullanılabilen firmalar (BG Econt/Speedy). */
  readonly codCarriers: readonly Carrier[];
}

/**
 * Güvenli Öde ödeme sayfası: teslim şekli, teslim adresi veya kargo ofisi, tutar dökümü.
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
  const [state, action] = useActionState(
    createOrderAction.bind(null, props.listingId, props.offerId),
    IDLE as FormState,
  );
  const values = state.values ?? {};
  const [kind, setKind] = useState<'ADDRESS' | 'POINT'>(
    values['address.kind'] === 'POINT' ? 'POINT' : 'ADDRESS',
  );
  const cod = fulfillment === 'CASH_ON_DELIVERY';
  const digital = fulfillment === 'DIGITAL' ? quote.digital : null;
  const needsAddress = fulfillment !== 'PICKUP' && fulfillment !== 'DIGITAL';
  const outOfStock = digital !== null && digital.maxQuantity < 1;
  const pointCarriers = cod
    ? quote.pointDelivery.carriers.filter((c) => props.codCarriers.includes(c))
    : quote.pointDelivery.carriers;
  const amounts = quote.amounts;
  const money = (m: Parameters<typeof formatMoney>[0]) => formatMoney(m, props.locale);

  const requote = (next: Fulfillment, nextQuantity: number) => {
    startQuote(async () => {
      const result = await quoteOrderAction(props.listingId, props.offerId, next, nextQuantity);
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
    const parsed = parseQuantity(raw, digital?.maxQuantity ?? 1);
    if (parsed === null || parsed === quantity) return;
    setQuantity(parsed);
    requote(fulfillment, parsed);
  };

  return (
    <form action={action} className="flex flex-col gap-4" data-testid="checkout-form">
      <input type="hidden" name="idempotencyKey" value={props.idempotencyKey} />
      <input type="hidden" name="fulfillment" value={fulfillment} />
      <input type="hidden" name="address.kind" value={kind} />
      <input type="hidden" name="quantity" value={quantity} />

      <Card className="flex flex-col gap-3">
        <fieldset className="flex flex-col gap-2">
          <legend className="font-semibold">{t('checkout.fulfillment')}</legend>
          {props.fulfillments.map((option) => (
            <label key={option} className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                name="fulfillmentChoice"
                value={option}
                checked={fulfillment === option}
                onChange={() => choose(option)}
                className="mt-1"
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
          {digital.maxQuantity > 1 ? (
            <Field
              id="checkout-quantity"
              label={t('checkout.digital.quantity')}
              hint={t('checkout.digital.quantityHint', { max: digital.maxQuantity })}
              error={state.fields?.quantity}
              className="max-w-40"
            >
              <Input
                type="number"
                min={1}
                max={digital.maxQuantity}
                step={1}
                inputMode="numeric"
                value={quantityInput}
                onChange={(e) => changeQuantity(e.target.value)}
                {...fieldAria(
                  'checkout-quantity',
                  state.fields?.quantity,
                  t('checkout.digital.quantityHint', { max: digital.maxQuantity }),
                )}
                data-testid="checkout-quantity"
              />
            </Field>
          ) : null}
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
        <Card className="flex flex-col gap-3" data-testid="checkout-address">
          <h2 className="font-semibold">{t('checkout.address')}</h2>
          {quote.pointDelivery.enabled && pointCarriers.length > 0 ? (
            <div className="flex gap-4 text-sm" role="radiogroup">
              {(['ADDRESS', 'POINT'] as const).map((option) => (
                <label key={option} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="addressKindChoice"
                    checked={kind === option}
                    onChange={() => setKind(option)}
                    data-testid={`address-kind-${option}`}
                  />
                  {t(`checkout.kind.${option}`)}
                </label>
              ))}
            </div>
          ) : null}
          <TextInput
            name="address.fullName"
            label={t('checkout.fullName')}
            state={state}
            required
          />
          <TextInput
            name="address.phone"
            label={t('checkout.phone')}
            state={state}
            type="tel"
            autoComplete="tel"
            required
          />
          {kind === 'POINT' && quote.pointDelivery.enabled ? (
            <>
              <Field
                id="address-carrier"
                label={t('checkout.carrier')}
                error={state.fields?.['address.carrier']}
              >
                <Select
                  name="address.carrier"
                  defaultValue={values['address.carrier'] ?? pointCarriers[0]}
                  {...fieldAria('address-carrier', state.fields?.['address.carrier'])}
                >
                  {pointCarriers.map((carrier) => (
                    <option key={carrier} value={carrier}>
                      {t(`carriers.${carrier}`)}
                    </option>
                  ))}
                </Select>
              </Field>
              <TextInput
                name="address.pointCode"
                label={t('checkout.pointCode')}
                hint={t('checkout.pointCodeHint')}
                state={state}
                required
              />
            </>
          ) : (
            <>
              <PlacePicker regions={props.regions} state={state} />
              <TextInput
                name="address.neighborhood"
                label={t('checkout.neighborhood')}
                state={state}
              />
              <TextInput
                name="address.line"
                label={t('checkout.line')}
                state={state}
                autoComplete="street-address"
                required
              />
              <TextInput
                name="address.postalCode"
                label={t('checkout.postalCode')}
                state={state}
                inputMode="numeric"
                autoComplete="postal-code"
                pattern={quote.postalCode.pattern}
                required={quote.postalCode.required}
              />
            </>
          )}
        </Card>
      ) : (
        <Alert tone="info">{t('checkout.pickupHint')}</Alert>
      )}

      <Card className="flex flex-col gap-2" aria-busy={quoting} data-testid="checkout-summary">
        <h2 className="font-semibold">{t('checkout.summary')}</h2>
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
          {quantity > 1 ? (
            <>
              <dt>{t('amounts.quantity')}</dt>
              <dd className="text-right">{quantity}</dd>
            </>
          ) : null}
          <dt>{t('amounts.item')}</dt>
          <dd className="text-right">{money(amounts.item)}</dd>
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
          <dt className="border-t border-border pt-2 font-semibold">{t('amounts.total')}</dt>
          <dd
            className="border-t border-border pt-2 text-right text-lg font-bold"
            data-testid="checkout-total"
          >
            {money(amounts.buyerTotal)}
          </dd>
        </dl>
        <p className="text-xs text-muted-foreground">
          {cod ? t('checkout.codNote') : t('checkout.escrowNote')}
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
    </form>
  );
}

function TextInput({
  name,
  label,
  hint,
  state,
  ...props
}: {
  readonly name: string;
  readonly label: string;
  readonly hint?: string;
  readonly state: FormState;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'name'>) {
  const id = name.replace('.', '-');
  const error = state.fields?.[name];
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <Input
        name={name}
        defaultValue={state.values?.[name]}
        maxLength={250}
        {...fieldAria(id, error, hint)}
        {...props}
      />
    </Field>
  );
}

/** İl → ilçe (TR) veya област → град (BG). Gönderilen değer en alt seçili yer. */
function PlacePicker({
  regions,
  state,
}: {
  readonly regions: readonly PlaceView[];
  readonly state: FormState;
}) {
  const t = useTranslations('web.orders');
  const [region, setRegion] = useState('');
  const [children, setChildren] = useState<readonly PlaceView[]>([]);
  const [place, setPlace] = useState('');
  const [loading, startLoad] = useTransition();
  const error = state.fields?.['address.placeId'];

  const pickRegion = (id: string) => {
    setRegion(id);
    setPlace('');
    setChildren([]);
    if (!id) return;
    startLoad(async () => setChildren(await placeChildrenAction(id)));
  };

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="address.placeId" value={place || region} />
      <Field id="address-region" label={t('checkout.region')} error={error}>
        <Select
          value={region}
          onChange={(e) => pickRegion(e.target.value)}
          required
          {...fieldAria('address-region', error)}
          data-testid="address-region"
        >
          <option value="">{t('checkout.choose')}</option>
          {regions.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="address-place" label={t('checkout.place')}>
        <Select
          value={place}
          onChange={(e) => setPlace(e.target.value)}
          disabled={loading || children.length === 0}
          required={children.length > 0}
          data-testid="address-place"
        >
          <option value="">{t('checkout.choose')}</option>
          {children.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </Field>
    </div>
  );
}
