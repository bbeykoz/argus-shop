'use client';

import { formatMoney } from '@argus/i18n/client';
import type { Locale } from '@argus/types';
import { Button } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import type { BuyRequestViewer } from '../../lib/buy-requests';
import { offerListingAction } from '../../server/actions/buy-requests';
import { OrderThumb } from '../orders/order-thumb';

/** Satıcının aynı kategorideki ilanları: her biri tek dokunuşla önerilir ya da geri alınır. */
export function OfferPicker({
  requestId,
  listings,
  max,
  locale,
}: {
  readonly requestId: string;
  readonly listings: BuyRequestViewer['listings'];
  /** Bir satıcının bu alım ilanına önerebileceği ilan sayısı. */
  readonly max: number;
  readonly locale: Locale;
}) {
  const t = useTranslations('web.buyRequests.offer');
  const [offered, setOffered] = useState<ReadonlySet<string>>(
    () => new Set(listings.filter((listing) => listing.offered).map(({ id }) => id)),
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const full = offered.size >= max;
  const toggle = (id: string) => {
    const next = !offered.has(id);
    startTransition(async () => {
      const result = await offerListingAction(requestId, id, next);
      if (result.status === 'error') {
        setError(result.message ?? null);
        return;
      }
      setError(null);
      setOffered((current) => {
        const copy = new Set(current);
        if (next) copy.add(id);
        else copy.delete(id);
        return copy;
      });
    });
  };
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex max-h-96 flex-col divide-y divide-border overflow-y-auto">
        {listings.map((listing) => {
          const on = offered.has(listing.id);
          return (
            <li key={listing.id} className="flex items-center gap-3 py-2.5">
              <OrderThumb cover={listing.cover} className="size-12" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium">{listing.title}</span>
                <span className="text-sm font-bold tabular-nums">
                  {listing.price ? formatMoney(listing.price, locale) : t('noPrice')}
                </span>
              </span>
              <Button
                type="button"
                size="sm"
                variant={on ? 'outline' : 'default'}
                aria-pressed={on}
                aria-label={
                  on
                    ? t('withdraw', { title: listing.title })
                    : t('addOf', { title: listing.title })
                }
                disabled={pending || (!on && full)}
                onClick={() => toggle(listing.id)}
                data-testid="wanted-offer"
              >
                {on ? t('added') : t('add')}
              </Button>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">{t('limit', { max })}</p>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
