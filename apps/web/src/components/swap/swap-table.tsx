'use client';

import { IDLE } from '@argus/bff';
import { formatNumberInput, formatPrice, parseNumberInput } from '@argus/i18n/client';
import type { Currency, Locale } from '@argus/types';
import { buttonVariants, cn, Field, fieldAria, Input } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import { swapBalance, swapTilt, type SwapPayer } from '../../lib/swap';
import { startSwapAction } from '../../server/actions/messaging';
import { FormAlert, SubmitButton } from '../form-parts';

export interface SwapListing {
  readonly id: string;
  readonly title: string;
  readonly cover: string | null;
  readonly priceMinor: number;
}

const PAYERS = ['ME', 'THEM'] as const;

function Cover({ listing, className }: { listing: SwapListing; className: string }) {
  return listing.cover ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={listing.cover}
      alt=""
      loading="lazy"
      decoding="async"
      className={cn('object-cover', className)}
    />
  ) : (
    <span aria-hidden className={cn('bg-muted', className)} />
  );
}

/** Terazi: iki kefede iki ilan; fark ödenince kol düzleşir. */
function Scale({
  tilt,
  theirs,
  mine,
  labels,
}: {
  readonly tilt: number;
  readonly theirs: SwapListing;
  readonly mine: SwapListing;
  readonly labels: { readonly theirs: string; readonly mine: string };
}) {
  const sides = [
    { key: 'theirs', listing: theirs, label: labels.theirs, drop: -tilt },
    { key: 'mine', listing: mine, label: labels.mine, drop: tilt },
  ] as const;
  return (
    <div className="relative mx-auto w-full max-w-lg pt-6 pb-4" data-testid="swap-scale">
      <span
        aria-hidden
        className="absolute inset-x-[18%] top-6 h-1.5 rounded-full bg-chart transition-transform duration-500 motion-reduce:transition-none"
        style={{ transform: `rotate(${tilt}deg)` }}
      />
      <span
        aria-hidden
        className="absolute top-3 left-1/2 size-7 -translate-x-1/2 rounded-full border-4 border-card-solid bg-chart"
      />
      <span
        aria-hidden
        className="absolute top-8 bottom-0 left-1/2 w-1.5 -translate-x-1/2 rounded-full bg-border"
      />
      <div className="grid grid-cols-2 gap-10 pt-10">
        {sides.map(({ key, listing, label, drop }) => (
          <figure
            key={key}
            className="flex flex-col items-center gap-2 transition-transform duration-500 motion-reduce:transition-none"
            style={{ transform: `translateY(${drop * 1.6}px)` }}
          >
            <Cover
              listing={listing}
              className="aspect-4/3 w-full rounded-xl border border-border shadow-md"
            />
            <figcaption className="text-center">
              <span className="block text-xs text-muted-foreground">{label}</span>
              <span className="line-clamp-2 text-sm font-medium">{listing.title}</span>
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}

/**
 * Takas masası (ADR-0148): kendi ilanını seçer, fark fiyatlardan gelir ve değiştirilebilir. Farkı
 * kimin ödeyeceği seçilir; teklif satıcıyla sohbete gider.
 */
export function SwapTable({
  theirs,
  mine,
  currency,
  locale,
  backHref,
}: {
  readonly theirs: SwapListing;
  readonly mine: readonly SwapListing[];
  readonly currency: Currency;
  readonly locale: Locale;
  readonly backHref: string;
}) {
  const t = useTranslations('web.swap');
  const [state, action] = useActionState(startSwapAction.bind(null, theirs.id), IDLE);
  const [own, setOwn] = useState(mine[0]!);
  const first = swapBalance(theirs.priceMinor, own.priceMinor);
  const [text, setText] = useState(formatNumberInput(first.amountMinor / 100, locale));
  const [side, setSide] = useState<Exclude<SwapPayer, null>>(first.payer ?? 'ME');

  const typed = parseNumberInput(text === '' ? '0' : text, locale);
  const valid = typed !== null && typed >= 0 && typed < 10_000_000_000;
  const amountMinor = valid ? Math.round(typed * 100) : 0;
  const payer: SwapPayer = amountMinor > 0 ? side : null;
  const money = (value: number) => formatPrice({ amountMinor: value, currency }, locale);

  const choose = (listing: SwapListing) => {
    const balance = swapBalance(theirs.priceMinor, listing.priceMinor);
    setOwn(listing);
    setText(formatNumberInput(balance.amountMinor / 100, locale));
    setSide(balance.payer ?? 'ME');
  };

  return (
    <form action={action} className="flex flex-col gap-6" data-testid="swap-table">
      <input type="hidden" name="own" value={own.id} />
      <input type="hidden" name="amountMinor" value={amountMinor} />
      <input type="hidden" name="payer" value={payer ?? ''} />

      <div className="rounded-2xl border border-border bg-muted/30 p-4 sm:p-6">
        <Scale
          tilt={swapTilt(theirs.priceMinor, own.priceMinor, { amountMinor, payer })}
          theirs={theirs}
          mine={own}
          labels={{ theirs: t('theirs'), mine: t('mine') }}
        />
        <div className="mx-auto grid max-w-lg grid-cols-2 gap-10 text-center text-lg font-bold tabular-nums">
          <span>{money(theirs.priceMinor)}</span>
          <span>{money(own.priceMinor)}</span>
        </div>
        <p
          aria-live="polite"
          className="mt-4 text-center text-xl font-extrabold"
          data-testid="swap-result"
        >
          {payer ? t(`result.${payer}`, { amount: money(amountMinor) }) : t('result.NONE')}
        </p>
      </div>

      <fieldset className="flex min-w-0 flex-col gap-3">
        <legend className="mb-3 font-semibold">{t('choose')}</legend>
        <ul className="flex snap-x gap-3 overflow-x-auto pb-2" data-testid="swap-mine">
          {mine.map((listing) => (
            // `relative`: gizli seçim kutusu şeridin içinde kalır, sayfayı genişletmez.
            <li key={listing.id} className="relative w-36 shrink-0 snap-start">
              <label
                className={cn(
                  'flex h-full cursor-pointer flex-col gap-1.5 rounded-xl border-2 p-2 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring',
                  listing.id === own.id ? 'border-chart bg-chart/10' : 'border-border',
                )}
              >
                <input
                  type="radio"
                  name="choice"
                  value={listing.id}
                  checked={listing.id === own.id}
                  onChange={() => choose(listing)}
                  className="sr-only"
                />
                <Cover listing={listing} className="aspect-4/3 w-full rounded-lg" />
                <span className="line-clamp-2 text-xs">{listing.title}</span>
                <span className="mt-auto text-sm font-bold tabular-nums">
                  {money(listing.priceMinor)}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      <div className="flex flex-wrap items-end gap-4">
        <Field
          id="swap-amount"
          label={t('amount', { currency })}
          error={valid ? undefined : t('invalid')}
        >
          <Input
            {...fieldAria('swap-amount', !valid, false)}
            inputMode="decimal"
            value={text}
            onChange={(event) => setText(event.target.value)}
            className="max-w-48"
            data-testid="swap-amount"
          />
        </Field>
        <fieldset disabled={amountMinor === 0} className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">{t('who')}</legend>
          <div className="flex gap-2">
            {PAYERS.map((option) => (
              <label
                key={option}
                className={cn(
                  'cursor-pointer rounded-full border px-4 py-2 text-sm transition-colors has-disabled:cursor-default has-disabled:opacity-60 has-focus-visible:ring-2 has-focus-visible:ring-ring',
                  payer === option ? 'border-chart bg-chart/15 font-semibold' : 'border-input',
                )}
              >
                <input
                  type="radio"
                  name="side"
                  value={option}
                  checked={side === option}
                  onChange={() => setSide(option)}
                  className="sr-only"
                />
                {t(`payer.${option}`)}
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <p className="rounded-xl border border-warning-foreground/20 bg-warning px-4 py-3 text-sm text-warning-foreground">
        {t('safety')}
      </p>
      <FormAlert state={state} />
      <div className="flex flex-wrap gap-3">
        <SubmitButton size="lg" disabled={!valid} data-testid="swap-submit">
          {t('submit')}
        </SubmitButton>
        <a href={backHref} className={buttonVariants({ variant: 'outline', size: 'lg' })}>
          {t('back')}
        </a>
      </div>
    </form>
  );
}
