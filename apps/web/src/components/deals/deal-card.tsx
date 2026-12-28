import { formatMoney } from '@argus/i18n';
import { listingSlugParam, type Locale } from '@argus/types';
import { cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { dealSaving, type DealListing } from '../../lib/deals';
import { dropPercent } from '../../lib/store-card';
import { MorphLink, MorphScope, MorphSource } from '../transition/morph';

/** Kürsünün birincisindeki kapağın ekrandaki genişliği. */
const LEAD_SIZES = '(min-width: 64rem) 44rem, (min-width: 40rem) 40vw, 100vw';

/**
 * Fırsat kartı (ADR-0131): köşede düşüş yüzdesi yazan fiyat etiketi, üstü çizili eski fiyat, yeni
 * fiyat ve aradaki fark. `lead` kürsünün birincisi (geniş ekranda büyük), `wide` ikinci ve üçüncüsü
 * (fotoğraf solda).
 */
export async function DealCard({
  card,
  locale,
  layout = 'card',
}: {
  readonly card: DealListing;
  readonly locale: Locale;
  readonly layout?: 'card' | 'lead' | 'wide';
}) {
  const t = await getTranslations('web.deals');
  const percent = dropPercent(card);
  const saving = dealSaving(card);
  const lead = layout === 'lead';
  const wide = layout === 'wide';
  return (
    <MorphScope kind="listing" id={card.id}>
      <article className="deal-card relative h-full w-full overflow-hidden rounded-2xl border border-border bg-card">
        <MorphLink
          href={{
            pathname: '/listing/[slug]',
            params: { slug: listingSlugParam(card.slug, card.id) },
          }}
          className={cn(
            'flex h-full flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
            lead && 'sm:flex-row lg:flex-col',
            wide && 'lg:flex-row',
          )}
          data-testid="deal-card"
        >
          {card.cover ? (
            // Depodaki 320 px küçük görsel, büyük kartta 800 px; boyut sabit, yerleşim kaymaz.
            <MorphSource>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={card.cover}
                {...(lead && card.coverMedium
                  ? {
                      srcSet: `${card.cover} 320w, ${card.coverMedium} 800w`,
                      sizes: LEAD_SIZES,
                    }
                  : {})}
                alt=""
                width={320}
                height={320}
                loading="lazy"
                className={cn(
                  'aspect-square w-full bg-muted object-cover',
                  lead &&
                    'aspect-[4/3] sm:aspect-square sm:w-2/5 lg:aspect-auto lg:min-h-0 lg:w-full lg:flex-1',
                  wide && 'lg:aspect-auto lg:h-full lg:w-2/5 lg:shrink-0',
                )}
              />
            </MorphSource>
          ) : (
            <span aria-hidden className="aspect-square w-full bg-muted" />
          )}
          <div className={cn('flex flex-1 flex-col gap-1 p-3', lead && 'sm:p-5 lg:flex-none')}>
            <h3
              className={cn(
                'line-clamp-2 text-sm font-semibold leading-snug',
                lead && 'sm:text-xl sm:font-bold',
              )}
            >
              {card.title}
            </h3>
            {card.place.length > 0 ? (
              <p className="truncate text-xs text-muted-foreground">{card.place.join(', ')}</p>
            ) : null}
            <p className="mt-auto flex flex-wrap items-baseline gap-x-2 pt-1">
              {card.previousPrice ? (
                <>
                  <span className="sr-only">{t('previous')}</span>
                  <s className={cn('text-xs text-muted-foreground', lead && 'sm:text-base')}>
                    {formatMoney(card.previousPrice, locale)}
                  </s>
                </>
              ) : null}
              {card.price ? (
                <span
                  className={cn(
                    'text-lg font-black tabular-nums text-price',
                    lead && 'sm:text-3xl',
                  )}
                  data-testid="deal-price"
                >
                  {formatMoney(card.price, locale)}
                </span>
              ) : null}
            </p>
            {saving ? (
              <p className="text-xs font-semibold text-trust">
                {t('saving', { amount: formatMoney(saving, locale) })}
              </p>
            ) : null}
          </div>
        </MorphLink>
        {percent !== null ? (
          <span
            className={cn(
              'deal-tag pointer-events-none absolute left-0 top-3',
              lead && 'deal-tag-lg',
            )}
            data-testid="deal-percent"
          >
            {t('percent', { percent })}
          </span>
        ) : null}
      </article>
    </MorphScope>
  );
}
