'use client';

import type { Locale, Market } from '@argus/types';
import { Button } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { ListingCard } from '../../lib/listing-api';
import { addRecent, parseRecent, recentStorageKey } from '../../lib/recently-viewed';
import { ListingCardView } from './listing-card-view';

/** Aynı sekmedeki değişikliği bildirmek için (storage olayı yalnızca diğer sekmelere gider). */
const CHANGE_EVENT = 'argus:recent';

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    // Depolama kapalı veya dolu: liste tutulmaz.
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('storage', onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

/** İlan sayfasında görünmez: ilanı tarayıcıdaki son gezilenler listesine ekler. */
export function RecentlyViewedTracker({
  market,
  card,
}: {
  readonly market: Market;
  readonly card: ListingCard;
}) {
  useEffect(() => {
    const key = recentStorageKey(market);
    write(key, JSON.stringify(addRecent(parseRecent(read(key)), card)));
  }, [market, card]);
  return null;
}

/**
 * Ana sayfada son gezilen ilanlar (Faz 3d): yalnızca tarayıcıda tutulur, sunucuya gitmez.
 * Sunucu çiziminde boştur; liste tarayıcıda okunur.
 */
export function RecentlyViewed({
  market,
  locale,
}: {
  readonly market: Market;
  readonly locale: Locale;
}) {
  const t = useTranslations('web.home');
  const tl = useTranslations('web.listing');
  const key = recentStorageKey(market);
  const raw = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  const cards = useMemo(() => parseRecent(raw), [raw]);
  if (cards.length === 0) return null;
  const labels = {
    noPrice: tl('noPrice'),
    sold: tl('sold'),
    safePayment: tl('safePayment'),
    urgent: tl('urgent'),
    promoted: tl('promoted'),
    store: tl('store'),
    video: tl('video'),
    units: { km: tl('units.km'), area: tl('units.area'), hours: tl('units.hours') },
  };
  return (
    <section
      aria-labelledby="recently-viewed"
      className="flex flex-col gap-4"
      data-testid="recently-viewed"
    >
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="recently-viewed" className="text-2xl font-bold">
            {t('recentTitle')}
          </h2>
          <p className="text-xs text-muted-foreground">{t('recentNote')}</p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={() => write(key, null)}>
          {t('recentClear')}
        </Button>
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {cards.map((card) => (
          <li key={card.id}>
            <ListingCardView card={card} locale={locale} labels={labels} />
          </li>
        ))}
      </ul>
    </section>
  );
}
