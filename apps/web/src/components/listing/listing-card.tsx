import { formatMoney } from '@argus/i18n';
import { listingSlugParam, type Locale } from '@argus/types';
import { Badge } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Link } from '../../i18n/navigation';
import type { ListingCard as Card } from '../../lib/listing-api';

/**
 * Vitrin kartı: kapak, başlık, fiyat, yer. `action` köşedeki kalp düğmesi gibi istemci
 * bileşenleri içindir; kartın bağlantısının dışında durur (iç içe etkileşimli öğe olmaz).
 */
export async function ListingCard({
  card,
  locale,
  action,
  layout = 'card',
}: {
  readonly card: Card;
  readonly locale: Locale;
  readonly action?: ReactNode;
  /** `row`: liste görünümü (küçük resim solda). */
  readonly layout?: 'card' | 'row';
}) {
  const t = await getTranslations('web.listing');
  const row = layout === 'row';
  return (
    <article
      className={
        row
          ? 'relative flex h-full overflow-hidden rounded-xl border border-border bg-card'
          : 'relative flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card'
      }
    >
      <Link
        href={{
          pathname: '/listing/[slug]',
          params: { slug: listingSlugParam(card.slug, card.id) },
        }}
        className={
          row
            ? 'flex flex-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
            : 'flex flex-1 flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
        }
        data-testid="listing-card"
      >
        {card.cover ? (
          // Depodaki 320 px küçük görsel.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={card.cover}
            alt=""
            width={320}
            height={240}
            loading="lazy"
            className={
              row
                ? 'aspect-[4/3] w-32 shrink-0 bg-muted object-cover sm:w-48'
                : 'aspect-[4/3] w-full bg-muted object-cover'
            }
          />
        ) : (
          <div
            aria-hidden
            className={
              row ? 'aspect-[4/3] w-32 shrink-0 bg-muted sm:w-48' : 'aspect-[4/3] w-full bg-muted'
            }
          />
        )}
        <div
          className={
            row ? 'flex min-w-0 flex-1 flex-col gap-1 p-3 pr-12' : 'flex flex-1 flex-col gap-1 p-3'
          }
        >
          <h3 className="line-clamp-2 text-sm font-medium">{card.title}</h3>
          {card.price ? (
            <p className="font-bold text-accent">{formatMoney(card.price, locale)}</p>
          ) : (
            <p className="text-sm text-muted-foreground">{t('noPrice')}</p>
          )}
          {card.place.length > 0 ? (
            <p className="truncate text-xs text-muted-foreground">{card.place.join(', ')}</p>
          ) : null}
          <div className="mt-auto flex flex-wrap gap-1 pt-1">
            {card.status === 'SOLD' ? <Badge tone="accent">{t('sold')}</Badge> : null}
            {card.safePayment ? <Badge tone="trust">{t('safePayment')}</Badge> : null}
          </div>
        </div>
      </Link>
      {action ? <div className="absolute right-2 top-2">{action}</div> : null}
    </article>
  );
}

/** Kart ızgarası (ekran genişliğine göre 2–4 sütun). */
export function CardGrid({
  children,
  testId,
}: {
  readonly children: ReactNode;
  readonly testId?: string;
}) {
  return (
    <ul
      className="grid auto-rows-fr grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
      data-testid={testId}
    >
      {children}
    </ul>
  );
}
