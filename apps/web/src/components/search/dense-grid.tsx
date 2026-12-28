import { formatMoney } from '@argus/i18n';
import { listingSlugParam, type Locale } from '@argus/types';
import { cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import type { ListingCard } from '../../lib/listing-api';
import { VideoBadge } from '../listing/video-badge';
import { MorphLink, MorphScope, MorphSource } from '../transition/morph';

/**
 * Sık vitrin ızgarası (giydirme b1, tablo dünyasında galeri): kare fotoğraf ve tek satır
 * başlık; üzerine gelince (veya klavyeyle odakta) fiyat ve yer alttan kayarak çıkar. Dokunmatik
 * ekranda ve "hareketi azalt" tercihinde fiyat şeridi sürekli görünür.
 */
export async function DenseGrid({
  items,
  locale,
  action,
  compare,
}: {
  readonly items: readonly ListingCard[];
  readonly locale: Locale;
  readonly action?: (card: ListingCard) => ReactNode;
  /** Karşılaştır onay kutusu (istemci adası). */
  readonly compare?: (card: ListingCard) => ReactNode;
}) {
  const t = await getTranslations('web.listing');
  const tTable = await getTranslations('web.search.table');
  return (
    <ul
      className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5"
      data-testid="search-results"
    >
      {items.map((card) => (
        <MorphScope key={card.id} kind="listing" id={card.id}>
          <li
            className={cn(
              'group relative overflow-hidden rounded-lg bg-card transition duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-black/30 motion-reduce:transform-none motion-reduce:transition-none',
              card.highlights?.frame
                ? 'border-2 border-accent'
                : 'border border-border hover:border-primary focus-within:border-primary',
            )}
            data-frame={card.highlights?.frame ? 'true' : undefined}
          >
            <MorphLink
              href={{
                pathname: '/listing/[slug]',
                params: { slug: listingSlugParam(card.slug, card.id) },
              }}
              className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              data-testid="listing-card"
            >
              <div className="relative aspect-square overflow-hidden bg-muted">
                {card.cover ? (
                  // Depodaki 320 px küçük görsel.
                  <MorphSource>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={card.cover}
                      alt=""
                      width={320}
                      height={320}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105 motion-reduce:transform-none motion-reduce:transition-none"
                    />
                  </MorphSource>
                ) : null}
                <div
                  className="absolute inset-x-0 bottom-0 flex flex-col bg-gradient-to-t from-black/85 via-black/60 to-transparent px-2 pb-1.5 pt-6 text-white transition duration-200 motion-reduce:transition-none motion-safe:[@media(hover:hover)]:translate-y-full motion-safe:[@media(hover:hover)]:group-hover:translate-y-0 motion-safe:[@media(hover:hover)]:group-focus-within:translate-y-0"
                  data-testid="dense-reveal"
                >
                  <span className="text-sm font-bold">
                    {card.price ? formatMoney(card.price, locale) : t('noPrice')}
                  </span>
                  {card.unitPrice ? (
                    <span className="text-[11px] tabular-nums opacity-90">
                      {tTable('unitPrice', {
                        price: formatMoney(card.unitPrice, locale, { trimZeros: true }),
                      })}
                    </span>
                  ) : null}
                  {card.place.length > 0 ? (
                    <span className="truncate text-[11px] opacity-80">{card.place.join(', ')}</span>
                  ) : null}
                </div>
                <div className="absolute left-1.5 top-1.5 flex flex-col items-start gap-1">
                  {card.highlights?.urgent ? (
                    <span
                      className="rounded bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground"
                      data-testid="listing-card-urgent"
                    >
                      {t('urgent')}
                    </span>
                  ) : null}
                  {card.hasVideo ? (
                    <VideoBadge label={t('video')} className="rounded text-[10px]" />
                  ) : null}
                </div>
              </div>
              <p
                className={cn(
                  'truncate px-2 py-1.5 text-xs',
                  card.highlights?.bold ? 'font-extrabold' : 'font-medium',
                )}
                data-bold={card.highlights?.bold ? 'true' : undefined}
              >
                {card.title}
              </p>
            </MorphLink>
            {action ? <div className="absolute right-1.5 top-1.5">{action(card)}</div> : null}
            {compare ? <div className="px-2 pb-2">{compare(card)}</div> : null}
          </li>
        </MorphScope>
      ))}
    </ul>
  );
}
