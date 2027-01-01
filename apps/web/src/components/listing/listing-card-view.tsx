import { formatPrice } from '@argus/i18n';
import { listingSlugParam, type Locale } from '@argus/types';
import { Badge } from '@argus/ui';
import type { ReactNode } from 'react';
import { specLine, type SpecUnits } from '../../lib/card-specs';
import type { ListingCard as Card } from '../../lib/listing-api';
import { Glyph } from '../world/glyph';
import { VideoBadge } from './video-badge';
import { MorphLink, MorphScope, MorphSource } from '../transition/morph';

export interface ListingCardViewProps {
  readonly card: Card;
  readonly locale: Locale;
  readonly action?: ReactNode;
  /** `row`: liste görünümü (küçük resim solda). */
  readonly layout?: 'card' | 'row';
  /** Ücretli öne çıkarılmış yerde (bant, vitrin): "öne çıkan" etiketi gösterilir. */
  readonly promoted?: boolean;
  readonly labels: {
    readonly noPrice: string;
    readonly sold: string;
    readonly safePayment: string;
    readonly urgent: string;
    readonly promoted: string;
    readonly store: string;
    readonly video: string;
    readonly units: SpecUnits;
  };
}

/**
 * Vitrin kartının görünümü: sunucu (`ListingCard`) ve istemci (son gezilenler) bileşenleri
 * ortak kullanır; metinler dışarıdan gelir.
 */
export function ListingCardView({
  card,
  locale,
  action,
  layout = 'card',
  promoted = false,
  labels,
}: ListingCardViewProps) {
  const row = layout === 'row';
  const highlights = card.highlights;
  const specs = specLine(card.specs, labels.units, locale);
  // Renkli çerçeve dopingi (Faz 8e): kalın vurgu rengi kenarlık.
  const border = highlights?.frame
    ? 'border-2 border-accent'
    : 'border border-border hover:border-primary hover:ring-1 hover:ring-primary focus-within:border-primary focus-within:ring-1 focus-within:ring-primary';
  // Üzerine gelince kart hafifçe kalkar ve çerçevesi belirginleşir (giydirme a).
  const hover =
    'transition duration-200 hover:-translate-y-1 hover:shadow-xl hover:shadow-black/30 focus-within:-translate-y-1 motion-reduce:transform-none motion-reduce:transition-none';
  return (
    <MorphScope kind="listing" id={card.id}>
      <article
        className={
          row
            ? `relative flex h-full overflow-hidden rounded-xl ${border} ${hover} bg-card`
            : `relative flex h-full flex-col overflow-hidden rounded-xl ${border} ${hover} bg-card`
        }
        data-frame={highlights?.frame ? 'true' : undefined}
      >
        <MorphLink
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
            <MorphSource>
              {/* eslint-disable-next-line @next/next/no-img-element */}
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
            </MorphSource>
          ) : (
            <div
              aria-hidden
              className={`flex aspect-[4/3] flex-col items-center justify-center gap-2 bg-linear-to-br from-chart/45 to-muted p-3 text-center text-foreground ${
                row ? 'w-32 shrink-0 sm:w-48' : 'w-full'
              }`}
              data-testid="listing-card-no-photo"
            >
              <Glyph name={card.game ? 'gamepad' : 'tag'} className="size-10" />
              {card.game ? (
                <span className="line-clamp-2 text-sm font-bold">{card.game.name}</span>
              ) : null}
            </div>
          )}
          <div
            className={
              row
                ? 'flex min-w-0 flex-1 flex-col gap-1 p-3 pr-12'
                : 'flex flex-1 flex-col gap-1 p-3'
            }
          >
            <h3
              className={`line-clamp-2 text-sm ${highlights?.bold ? 'font-extrabold' : 'font-medium'}`}
              data-bold={highlights?.bold ? 'true' : undefined}
            >
              {card.title}
            </h3>
            {card.price ? (
              <p className="font-bold text-accent">{formatPrice(card.price, locale)}</p>
            ) : (
              <p className="text-sm text-muted-foreground">{labels.noPrice}</p>
            )}
            {specs ? (
              <p
                className="line-clamp-2 text-xs font-medium text-foreground/85"
                data-testid="listing-card-specs"
              >
                {specs}
              </p>
            ) : null}
            {card.place.length > 0 ? (
              <p className="truncate text-xs text-muted-foreground">{card.place.join(', ')}</p>
            ) : null}
            <div className="mt-auto flex flex-wrap gap-1 pt-1">
              {promoted ? <Badge tone="neutral">{labels.promoted}</Badge> : null}
              {highlights?.urgent ? (
                <Badge tone="primary" data-testid="listing-card-urgent">
                  {labels.urgent}
                </Badge>
              ) : null}
              {card.status === 'SOLD' ? <Badge tone="accent">{labels.sold}</Badge> : null}
              {card.safePayment ? <Badge tone="trust">{labels.safePayment}</Badge> : null}
              {card.store ? (
                <Badge tone="primary" data-testid="listing-card-store" title={labels.store}>
                  {card.store.name}
                </Badge>
              ) : null}
            </div>
          </div>
        </MorphLink>
        {card.hasVideo ? (
          <VideoBadge label={labels.video} className="pointer-events-none absolute left-2 top-2" />
        ) : null}
        {action ? <div className="absolute right-2 top-2">{action}</div> : null}
      </article>
    </MorphScope>
  );
}
