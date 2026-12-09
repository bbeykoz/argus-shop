'use client';

import {
  getMarketConfig,
  PARCEL_SIZES,
  QuoteError,
  quoteOrder,
  type FeeTable,
  type ParcelSize,
  type ShippingPayer,
} from '@argus/config';
import { formatMoney } from '@argus/i18n';
import {
  allowedDelivery,
  deliveryRequired,
  safePaymentAllowed,
  money,
  type DeliveryOption,
  type ListingType,
  type Locale,
  type Market,
} from '@argus/types';
import { Card } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import type { MoneyView } from '../../lib/listing-api';
import { updateListingAction } from '../../server/actions/listings';
import { StepFooter, useStepSave, type StepContext } from './step-nav';

/**
 * Teslimat seçenekleri (ilan tipine göre), Güvenli Öde tercihi; kargoda paket boyutu ve kargo
 * ücretini ödeyen. "Elinize geçecek tutar" ödeme sayfasıyla aynı hesaptan (`quoteOrder`).
 */
export function DeliveryStep({
  context,
  type,
  delivery,
  safePayment,
  parcelSize,
  shippingPayer,
  market,
  locale,
  price,
  categoryKeys,
  mediated,
  fees,
}: {
  readonly context: StepContext;
  readonly type: ListingType;
  readonly delivery: readonly DeliveryOption[];
  readonly safePayment: boolean;
  readonly parcelSize: ParcelSize;
  readonly shippingPayer: ShippingPayer;
  readonly market: Market;
  readonly locale: Locale;
  readonly price: MoneyView | null;
  readonly categoryKeys: readonly string[];
  /** Hesap satışında satıcının seçtiği aracılık (komisyon farklı). */
  readonly mediated: boolean;
  /** API'deki geçerli ücret tablosu; yoksa yapılandırmadaki. */
  readonly fees: FeeTable | null;
}) {
  const t = useTranslations('web.wizard.delivery');
  const tDelivery = useTranslations('listing.delivery');
  const step = useStepSave(context);
  const options = allowedDelivery(type);
  // Dijital üründe tek seçenek var; işaretli gelir.
  const [chosen, setChosen] = useState<readonly DeliveryOption[]>(() => {
    const kept = delivery.filter((d) => options.includes(d));
    return options.length === 1 ? options : kept;
  });
  const [safe, setSafe] = useState(safePayment && safePaymentAllowed(type));
  const [size, setSize] = useState<ParcelSize>(parcelSize);
  const [payer, setPayer] = useState<ShippingPayer>(shippingPayer);
  const [error, setError] = useState<string | undefined>();
  const config = getMarketConfig(market);
  const shipping = chosen.includes('SHIPPING');
  const parcelPrice = money(config.shipping.parcelPrices[size], config.currency);
  const earnings = (() => {
    if (!price) return null;
    try {
      return quoteOrder(fees ? { ...config.payments, ...fees } : config.payments, {
        item: money(price.amountMinor, config.currency),
        shipping: shipping ? parcelPrice : money(0, config.currency),
        shippingPayer: payer,
        categoryKeys,
        mediated,
      });
    } catch (e) {
      if (e instanceof QuoteError) return null;
      throw e;
    }
  })();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (deliveryRequired(type) && chosen.length === 0) {
      setError(t('required'));
      return;
    }
    setError(undefined);
    step.save(() =>
      updateListingAction(context.listingId, {
        delivery: chosen,
        safePayment: safe,
        parcelSize: size,
        shippingPayer: payer,
      }),
    );
  };

  const fieldError = error ?? step.state.fields?.delivery;
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <Card className="flex flex-col gap-3">
        <fieldset className="flex flex-col gap-2" aria-describedby="delivery-hint">
          <legend className="text-lg font-semibold">{t('title')}</legend>
          <p id="delivery-hint" className="text-sm text-muted-foreground">
            {t(`hint.${type === 'DIGITAL' ? 'digital' : 'physical'}`)}
          </p>
          {options.map((option) => (
            <label key={option} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={chosen.includes(option)}
                disabled={options.length === 1}
                onChange={(event) =>
                  setChosen(
                    event.target.checked ? [...chosen, option] : chosen.filter((d) => d !== option),
                  )
                }
              />
              {tDelivery(option)}
            </label>
          ))}
          {fieldError ? (
            <p role="alert" className="text-xs font-medium text-danger">
              {fieldError}
            </p>
          ) : null}
        </fieldset>
      </Card>
      {shipping ? (
        <Card className="flex flex-col gap-4">
          <fieldset className="flex flex-col gap-2">
            <legend className="font-semibold">{t('parcel.title')}</legend>
            <p className="text-sm text-muted-foreground">{t('parcel.hint')}</p>
            {PARCEL_SIZES.map((option) => (
              <label key={option} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="parcelSize"
                  checked={size === option}
                  onChange={() => setSize(option)}
                />
                <span>{t(`parcel.${option}`)}</span>
                <span className="text-muted-foreground">
                  {formatMoney(
                    money(config.shipping.parcelPrices[option], config.currency),
                    locale,
                  )}
                </span>
              </label>
            ))}
          </fieldset>
          <fieldset className="flex flex-col gap-2">
            <legend className="font-semibold">{t('payer.title')}</legend>
            {(['BUYER', 'SELLER'] as const).map((option) => (
              <label key={option} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="shippingPayer"
                  checked={payer === option}
                  onChange={() => setPayer(option)}
                />
                {t(`payer.${option}`)}
              </label>
            ))}
          </fieldset>
        </Card>
      ) : null}
      {safePaymentAllowed(type) ? (
        <Card className="flex flex-col gap-3 border-trust/40">
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              className="mt-1"
              checked={safe}
              onChange={(event) => setSafe(event.target.checked)}
              data-testid="safe-payment"
            />
            <span className="flex flex-col gap-1">
              <span className="font-semibold text-trust">{t('safeTitle')}</span>
              <span className="text-sm text-muted-foreground">{t('safeBody')}</span>
            </span>
          </label>
          {safe && earnings ? (
            <dl
              className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm"
              data-testid="earnings"
            >
              <dt>{t('earnings.price')}</dt>
              <dd className="text-right">{formatMoney(earnings.item, locale)}</dd>
              <dt>{t('earnings.commission')}</dt>
              <dd className="text-right">−{formatMoney(earnings.sellerCommission, locale)}</dd>
              {earnings.sellerShipping.amountMinor > 0 ? (
                <>
                  <dt>{t('earnings.shipping')}</dt>
                  <dd className="text-right">−{formatMoney(earnings.sellerShipping, locale)}</dd>
                </>
              ) : null}
              <dt className="font-semibold text-trust">{t('earnings.net')}</dt>
              <dd className="text-right font-semibold text-trust">
                {formatMoney(earnings.sellerNet, locale)}
              </dd>
            </dl>
          ) : null}
        </Card>
      ) : null}
      <StepFooter context={context} pending={step.pending} state={step.state} />
    </form>
  );
}
