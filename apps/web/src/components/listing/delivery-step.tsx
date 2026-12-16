'use client';

import {
  depositBounds,
  getMarketConfig,
  isDepositCategory,
  PARCEL_SIZES,
  QuoteError,
  quoteOrder,
  type FeeTable,
  type ParcelSize,
  type ShippingPayer,
} from '@argus/config';
import { formatMoney } from '@argus/i18n';
import { formatAmountInput, parseAmountInput } from '@argus/i18n/client';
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
import { Card, Field, fieldAria, Input } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import type { MoneyView } from '../../lib/listing-api';
import { updateListingAction } from '../../server/actions/listings';
import { StepFooter, useStepSave, type StepContext } from './step-nav';

/**
 * Teslimat seçenekleri (ilan tipine göre), Güvenli Öde tercihi; kargoda paket boyutu ve kargo
 * ücretini ödeyen. "Elinize geçecek tutar" ödeme sayfasıyla aynı hesaptan (`quoteOrder`).
 * Kapora kategorilerinde (araç, emlak; Faz 8h) Güvenli Öde kaporadır: satıcı tutarı fiyata
 * göre market sınırları içinde girer, komisyon alınmaz.
 */
export function DeliveryStep({
  context,
  type,
  delivery,
  safePayment,
  depositMinor,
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
  readonly depositMinor: number | null;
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
  const depositMode = isDepositCategory(config.deposit, categoryKeys);
  const bounds =
    depositMode && price
      ? depositBounds(config.deposit, money(price.amountMinor, config.currency))
      : null;
  const [depositText, setDepositText] = useState(
    depositMinor === null ? '' : formatAmountInput(depositMinor, config.currency, locale),
  );
  const [depositError, setDepositError] = useState<string | undefined>();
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
    let deposit: number | null = null;
    if (depositMode && safe) {
      const parsed = parseAmountInput(depositText.trim(), config.currency, locale);
      if (!bounds) {
        setDepositError(t('deposit.priceTooLow'));
        return;
      }
      if (parsed === null || parsed < bounds.minMinor || parsed > bounds.maxMinor) {
        setDepositError(t('deposit.range', depositRange));
        return;
      }
      deposit = parsed;
    }
    setDepositError(undefined);
    step.save(() =>
      updateListingAction(context.listingId, {
        delivery: chosen,
        safePayment: safe,
        parcelSize: size,
        shippingPayer: payer,
        ...(depositMode ? { depositMinor: deposit } : {}),
      }),
    );
  };

  const depositRange = bounds
    ? {
        min: formatMoney(money(bounds.minMinor, config.currency), locale),
        max: formatMoney(money(bounds.maxMinor, config.currency), locale),
      }
    : { min: '', max: '' };
  const depositFieldError = depositError ?? step.state.fields?.depositMinor;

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
      {safePaymentAllowed(type) && depositMode ? (
        <Card className="flex flex-col gap-3 border-trust/40" data-testid="deposit-card">
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              className="mt-1"
              checked={safe}
              onChange={(event) => setSafe(event.target.checked)}
              data-testid="safe-payment"
            />
            <span className="flex flex-col gap-1">
              <span className="font-semibold text-trust">{t('deposit.title')}</span>
              <span className="text-sm text-muted-foreground">
                {t('deposit.body', {
                  fee: formatMoney(money(config.deposit.buyerFeeMinor, config.currency), locale),
                  days: config.deposit.appointmentDays,
                })}
              </span>
            </span>
          </label>
          {safe ? (
            bounds ? (
              <Field
                id="deposit"
                label={t('deposit.label')}
                hint={t('deposit.hint', depositRange)}
                error={depositFieldError}
              >
                <div className="flex items-center gap-2">
                  <Input
                    {...fieldAria('deposit', depositFieldError, true)}
                    inputMode="decimal"
                    autoComplete="off"
                    value={depositText}
                    onChange={(event) => setDepositText(event.target.value)}
                    className="max-w-xs"
                  />
                </div>
              </Field>
            ) : (
              <p role="alert" className="text-xs font-medium text-danger">
                {t('deposit.priceTooLow')}
              </p>
            )
          ) : null}
        </Card>
      ) : null}
      {safePaymentAllowed(type) && !depositMode ? (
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
