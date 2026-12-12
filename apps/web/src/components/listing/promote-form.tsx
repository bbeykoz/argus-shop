'use client';

import type { PromotionKind } from '@argus/config';
import { formatDateTime, formatMoney } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { Card, Select } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import { IDLE, type FormState } from '@argus/bff';
import {
  selectionTotal,
  type PromotionMethod,
  type PromotionProduct,
  type PromotionSelection,
} from '../../lib/promotions';
import type { MoneyView } from '../../lib/listing-api';
import { purchasePromotionAction } from '../../server/actions/promotions';
import { FormAlert, SubmitButton } from '../form-parts';

/**
 * Doping seçimi (Faz 8e): ürün başına işaret ve süre, KDV dahil toplam, ödeme yöntemi. Fiyat
 * gösterim içindir; tutarı API yapılandırmadan yeniden hesaplar. Cüzdan bakiyesi yetmezse
 * cüzdan seçeneği kapanır.
 */
export function PromoteForm(props: {
  readonly listingId: string;
  readonly products: readonly PromotionProduct[];
  readonly wallet: MoneyView;
  /** Mağaza kredisi (ADR-0058): alımın tamamını karşılarsa seçilebilir. */
  readonly credit: { readonly available: MoneyView; readonly renewsAt: string } | null;
  readonly locale: Locale;
  readonly timeZone: string;
  readonly idempotencyKey: string;
}) {
  const t = useTranslations('web.promote');
  const tKinds = useTranslations('listing.promotions.kinds');
  const [state, action] = useActionState(
    purchasePromotionAction.bind(null, props.listingId),
    IDLE as FormState,
  );
  const [selection, setSelection] = useState<PromotionSelection>({});
  const [method, setMethod] = useState<PromotionMethod>('CARD');
  const total = selectionTotal(props.products, selection);
  const currency = props.wallet.currency;
  const walletShort = total > props.wallet.amountMinor;
  const creditShort = !props.credit || total > props.credit.available.amountMinor;
  const chosenMethod: PromotionMethod =
    (method === 'WALLET' && walletShort) || (method === 'CREDIT' && creditShort) ? 'CARD' : method;
  const money = (amountMinor: number) => formatMoney({ amountMinor, currency }, props.locale);

  const toggle = (product: PromotionProduct, checked: boolean) =>
    setSelection((current) => {
      const next = { ...current };
      if (checked) next[product.kind] = product.options[0]!.days;
      else delete next[product.kind];
      return next;
    });
  const setDays = (kind: PromotionKind, days: number) =>
    setSelection((current) => ({ ...current, [kind]: days }));

  return (
    <form action={action} className="flex flex-col gap-4" data-testid="promote-form">
      <input type="hidden" name="idempotencyKey" value={props.idempotencyKey} />
      <Card className="flex flex-col gap-3">
        <h2 className="font-semibold">{t('products')}</h2>
        <ul className="flex flex-col divide-y divide-border">
          {props.products.map((product) => {
            const days = selection[product.kind];
            const checked = days !== undefined;
            return (
              <li
                key={product.kind}
                className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center"
                data-testid={`promote-${product.kind}`}
              >
                <label className="flex flex-1 items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    name={`p_${product.kind}`}
                    checked={checked}
                    onChange={(event) => toggle(product, event.target.checked)}
                    className="mt-1"
                    data-testid={`promote-check-${product.kind}`}
                  />
                  <span className="flex flex-col">
                    <span className="font-medium">{tKinds(`${product.kind}.name`)}</span>
                    <span className="text-muted-foreground">
                      {tKinds(`${product.kind}.description`)}
                    </span>
                    {product.activeUntil ? (
                      <span className="text-trust" data-testid="promote-active-until">
                        {t('activeUntil', {
                          date: formatDateTime(
                            new Date(product.activeUntil),
                            props.locale,
                            props.timeZone,
                          ),
                        })}
                      </span>
                    ) : null}
                  </span>
                </label>
                <Select
                  name={`d_${product.kind}`}
                  aria-label={t('duration')}
                  value={String(days ?? product.options[0]!.days)}
                  onChange={(event) => setDays(product.kind, Number(event.target.value))}
                  disabled={!checked}
                  className="sm:w-56"
                >
                  {product.options.map((option) => (
                    <option key={option.days} value={option.days}>
                      {t('option', {
                        days: option.days,
                        price: formatMoney(option.price, props.locale),
                      })}
                    </option>
                  ))}
                </Select>
              </li>
            );
          })}
        </ul>
        <p className="text-right font-semibold" data-testid="promote-total">
          {t('total', { amount: money(total) })}
        </p>
      </Card>

      <Card className="flex flex-col gap-3">
        <fieldset className="flex flex-col gap-2">
          <legend className="font-semibold">{t('methodTitle')}</legend>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="radio"
              name="method"
              value="CARD"
              checked={chosenMethod === 'CARD'}
              onChange={() => setMethod('CARD')}
              className="mt-1"
              data-testid="promote-method-CARD"
            />
            <span>{t('methodCard')}</span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="radio"
              name="method"
              value="WALLET"
              checked={chosenMethod === 'WALLET'}
              onChange={() => setMethod('WALLET')}
              disabled={walletShort}
              className="mt-1"
              data-testid="promote-method-WALLET"
            />
            <span className="flex flex-col">
              <span>{t('methodWallet', { amount: formatMoney(props.wallet, props.locale) })}</span>
              {walletShort && total > 0 ? (
                <span className="text-muted-foreground">{t('walletShort')}</span>
              ) : null}
            </span>
          </label>
          {props.credit ? (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                name="method"
                value="CREDIT"
                checked={chosenMethod === 'CREDIT'}
                onChange={() => setMethod('CREDIT')}
                disabled={creditShort}
                className="mt-1"
                data-testid="promote-method-CREDIT"
              />
              <span className="flex flex-col">
                <span>
                  {t('methodCredit', {
                    amount: formatMoney(props.credit.available, props.locale),
                    date: formatDateTime(
                      new Date(props.credit.renewsAt),
                      props.locale,
                      props.timeZone,
                    ),
                  })}
                </span>
                {creditShort && total > 0 ? (
                  <span className="text-muted-foreground">{t('creditShort')}</span>
                ) : null}
              </span>
            </label>
          ) : null}
        </fieldset>
        <p className="text-xs text-muted-foreground">{t('noRefund')}</p>
        <FormAlert state={state} />
        <SubmitButton
          variant="trust"
          className="self-start"
          disabled={total === 0}
          data-testid="promote-submit"
        >
          {t('submit')}
        </SubmitButton>
      </Card>
    </form>
  );
}
