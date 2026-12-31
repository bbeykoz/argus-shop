'use client';

import type { FormState } from '@argus/bff';
import { IDLE } from '@argus/bff';
import { formatAmountInput, formatMoney, parseAmountInput } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { Button, cn, Field, fieldAria, Input } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useState, useTransition } from 'react';
import { offerPresets } from '../../lib/favorite-offer';
import type { MoneyView } from '../../lib/listing-api';
import {
  cancelFavoriteOfferAction,
  sendFavoriteOfferAction,
} from '../../server/actions/favorite-offers';
import { FormAlert, SubmitButton } from '../form-parts';
import { FavoriteOfferCard } from './favorite-offer-card';

/** Satıcının özel fiyat formu: hazır indirimler, tutar ve alıcının göreceği kutunun önizlemesi. */
export function FavoriteOfferForm({
  listingId,
  price,
  bounds,
  audience,
  expiresAt,
  referenceDays,
  locale,
  timeZone,
}: {
  readonly listingId: string;
  readonly price: MoneyView;
  readonly bounds: { readonly min: number; readonly max: number };
  readonly audience: number;
  readonly expiresAt: string;
  readonly referenceDays: number;
  readonly locale: Locale;
  readonly timeZone: string;
}) {
  const t = useTranslations('web.favoriteOffer');
  const { currency } = price;
  const [state, action] = useActionState(
    sendFavoriteOfferAction.bind(null, listingId, currency),
    IDLE as FormState,
  );
  const presets = offerPresets(price.amountMinor, bounds);
  const start = presets[1] ?? presets[0];
  const input = (amountMinor: number) => formatAmountInput(amountMinor, currency, locale);
  const [amount, setAmount] = useState(() => input(start?.amountMinor ?? bounds.max));
  const money = (amountMinor: number) => formatMoney({ amountMinor, currency }, locale);
  const typed = parseAmountInput(amount, currency, locale);
  const valid = typed !== null && typed >= bounds.min && typed <= bounds.max;
  const error = state.fields?.amount;
  const hint = t('range', { min: money(bounds.min), max: money(bounds.max) });
  return (
    <form action={action} className="grid gap-6 lg:grid-cols-2" data-testid="favorite-offer-form">
      <div className="flex flex-col gap-4">
        {presets.length > 0 ? (
          <div role="group" aria-label={t('presets')} className="flex flex-wrap gap-2">
            {presets.map((preset) => {
              const active = typed === preset.amountMinor;
              return (
                <button
                  key={preset.rate}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setAmount(input(preset.amountMinor))}
                  className={cn(
                    'rounded-full px-3 py-1.5 text-sm font-semibold',
                    active ? 'bg-primary text-primary-foreground' : 'bg-muted hover:bg-muted/70',
                  )}
                  data-testid="favorite-offer-preset"
                >
                  {t('preset', { rate: preset.rate })}
                </button>
              );
            })}
          </div>
        ) : null}
        <Field id="favorite-offer-amount" label={t('amount')} hint={hint} error={error}>
          <Input
            name="amount"
            inputMode="decimal"
            required
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            data-testid="favorite-offer-input"
            {...fieldAria('favorite-offer-amount', error, hint)}
          />
        </Field>
        <p className="text-xs text-muted-foreground">{t('reference', { days: referenceDays })}</p>
        <FormAlert state={state} />
        <SubmitButton disabled={!valid} data-testid="favorite-offer-submit">
          {t('submit', { count: audience })}
        </SubmitButton>
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold">{t('preview')}</p>
        <FavoriteOfferCard
          amount={{ amountMinor: valid ? typed : bounds.max, currency }}
          price={price}
          expiresAt={expiresAt}
          locale={locale}
          timeZone={timeZone}
        />
      </div>
    </form>
  );
}

/** Süren özel fiyatı durdurur. */
export function CancelFavoriteOffer({ listingId }: { readonly listingId: string }) {
  const t = useTranslations('web.favoriteOffer');
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={pending}
        data-testid="favorite-offer-cancel"
        onClick={() => {
          if (!window.confirm(t('confirmCancel'))) return;
          startTransition(async () => {
            const result = await cancelFavoriteOfferAction(listingId);
            setError(result.status === 'error' ? (result.message ?? null) : null);
          });
        }}
      >
        {t('cancel')}
      </Button>
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
