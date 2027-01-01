'use client';

import { OUTFIT_OPTIONAL, type OutfitSlot } from '@argus/config';
import { formatMoney } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { Button } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ruleText } from '../../lib/multi-buy';
import {
  outfitProducts,
  outfitQuery,
  outfitSavings,
  priceOf,
  priceRange,
  shuffleOutfit,
  type OutfitOffer,
  type OutfitRail,
  type OutfitState,
} from '../../lib/outfits';
import { AskFriendsButton } from '../boards/board-create';
import { useHydrated } from '../form-parts';
import { ShareButton } from '../listing/share-button';
import { OutfitBag } from './outfit-bag';
import { OutfitRow } from './outfit-row';

/** Bütçe çubuğunun adımları: en ucuz kombinden en pahalıya. Son adım "sınır yok". */
const BUDGET_STEPS = 20;

/**
 * Kombin yap (ADR-0145): parçalar raylarda kayar, "Şaşırt beni" bütçeye göre karıştırır, kilitli
 * parça yerinde kalır. Kombin her değişiklikte adrese yazılır; bağlantı aynı kombini açar.
 */
export function OutfitStudio({
  rails,
  initial,
  offers,
  pageUrl,
  canAsk,
  locale,
}: {
  readonly rails: readonly OutfitRail[];
  readonly initial: OutfitState;
  readonly offers: readonly OutfitOffer[];
  /** Bu sayfanın sorgusuz tam adresi (paylaşım bağlantısı için). */
  readonly pageUrl: string;
  readonly canAsk: boolean;
  readonly locale: Locale;
}) {
  const t = useTranslations('web.outfits');
  const tMultiBuy = useTranslations('web.multiBuy');
  const hydrated = useHydrated();
  const [state, setState] = useState(initial);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [locked, setLocked] = useState<ReadonlySet<OutfitSlot>>(new Set());
  const [budgetStep, setBudgetStep] = useState(BUDGET_STEPS);
  const [buying, setBuying] = useState(false);

  const currency = rails[0]!.products[0]!.price.currency;
  const money = (amountMinor: number) => formatMoney({ amountMinor, currency }, locale);
  const items = outfitProducts(rails, state);
  const total = priceOf(items);
  const savings = outfitSavings(offers, state.style, items);
  const range = priceRange(rails, state.without);
  const budget =
    budgetStep === BUDGET_STEPS
      ? null
      : // Tam lira ya da avroya yuvarlanır.
        Math.ceil((range.min + ((range.max - range.min) * budgetStep) / BUDGET_STEPS) / 100) * 100;
  const ids = items.map(({ product }) => product.id);
  const url = (next: OutfitState) => `?${new URLSearchParams(outfitQuery(next))}`;
  const names = {
    top: t('slots.top'),
    bottom: t('slots.bottom'),
    shoes: t('slots.shoes'),
    outer: t('slots.outer'),
    extra: t(state.style === 'women' ? 'slots.bag' : 'slots.accessory'),
  };

  const update = (next: OutfitState) => {
    setState(next);
    setBuying(false);
    window.history.replaceState(null, '', url(next));
  };
  const shuffle = () => {
    setDirection(direction === 1 ? -1 : 1);
    update({ ...state, picks: shuffleOutfit(rails, state, { locked, budget }) });
  };
  const toggleLock = (slot: OutfitSlot) => {
    const next = new Set(locked);
    if (!next.delete(slot)) next.add(slot);
    setLocked(next);
  };
  const toggleOff = (slot: OutfitSlot) =>
    update({
      ...state,
      without: state.without.includes(slot)
        ? state.without.filter((other) => other !== slot)
        : [...state.without, slot],
    });

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="flex min-w-0 flex-col gap-3">
        <ol
          className="grid min-w-0 grid-cols-2 gap-3 md:grid-cols-6 md:gap-4"
          data-testid="outfit-rows"
        >
          {rails.map(({ slot, products }) => (
            <OutfitRow
              key={slot}
              slot={slot}
              name={names[slot]}
              products={products}
              current={products.find(({ id }) => id === state.picks[slot]) ?? products[0]!}
              direction={direction}
              locked={locked.has(slot)}
              off={state.without.includes(slot)}
              optional={OUTFIT_OPTIONAL.includes(slot)}
              ready={hydrated}
              locale={locale}
              onPick={(id, towards) => {
                setDirection(towards);
                update({ ...state, picks: { ...state.picks, [slot]: id } });
              }}
              onLock={() => toggleLock(slot)}
              onOff={() => toggleOff(slot)}
            />
          ))}
        </ol>
        {/* Dar ekranda özet parçaların altında kalır: toplam ve karıştırma parçalarla birlikte durur. */}
        <div className="sticky bottom-24 z-20 flex items-center justify-between gap-3 rounded-2xl border border-border bg-card-solid px-4 py-2.5 shadow-xl shadow-black/40 lg:hidden">
          <strong className="text-lg tabular-nums text-price">{money(total)}</strong>
          <Button disabled={!hydrated} onClick={shuffle} data-testid="outfit-shuffle-bar">
            {t('shuffle')}
          </Button>
        </div>
      </div>
      <aside
        aria-label={t('summary')}
        className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 lg:sticky lg:top-24"
      >
        <div>
          <p className="text-sm text-muted-foreground">{t('total', { count: items.length })}</p>
          <p className="text-3xl font-black tabular-nums text-price" data-testid="outfit-total">
            {money(total)}
          </p>
          {savings.map(({ offer, saved }) => (
            <p
              key={offer.id}
              className="mt-1 text-sm font-semibold text-trust"
              data-testid="outfit-saving"
            >
              {t('saving', {
                store: offer.store.name,
                rule: ruleText(tMultiBuy, offer),
                amount: money(saved),
              })}
            </p>
          ))}
        </div>
        {range.max > range.min ? (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="outfit-budget" className="flex justify-between gap-2 text-sm">
              <span className="font-medium">{t('budget')}</span>
              <span className="font-bold tabular-nums" data-testid="outfit-budget-value">
                {budget === null ? t('budgetAny') : money(budget)}
              </span>
            </label>
            <input
              id="outfit-budget"
              type="range"
              min={0}
              max={BUDGET_STEPS}
              value={budgetStep}
              aria-valuetext={budget === null ? t('budgetAny') : money(budget)}
              onChange={(event) => setBudgetStep(Number(event.target.value))}
              className="w-full accent-primary"
              data-testid="outfit-budget"
            />
            {budget !== null && total > budget ? (
              <p role="status" className="text-xs text-danger" data-testid="outfit-over">
                {t('over', { amount: money(total - budget) })}
              </p>
            ) : null}
          </div>
        ) : null}
        <Button size="lg" disabled={!hydrated} onClick={shuffle} data-testid="outfit-shuffle">
          {t('shuffle')}
        </Button>
        {buying ? (
          <OutfitBag key={ids.join()} products={items.map(({ product }) => product)} />
        ) : (
          <Button
            variant="outline"
            disabled={!hydrated}
            onClick={() => setBuying(true)}
            data-testid="outfit-buy"
          >
            {t('buy')}
          </Button>
        )}
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
          {canAsk ? <AskFriendsButton listingIds={ids} /> : null}
          <ShareButton url={pageUrl + url(state)} title={t('title')} />
        </div>
      </aside>
    </div>
  );
}
