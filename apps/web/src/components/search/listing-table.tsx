import { formatDate, formatMoney } from '@argus/i18n';
import { listingSlugParam, type Locale } from '@argus/types';
import { Badge, cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import type { ListingCard, TableColumn } from '../../lib/listing-api';
import { cellText, splitColumns } from '../../lib/table-cells';
import { RowPreview } from '../listing/row-preview';
import { VideoBadge } from '../listing/video-badge';
import { MorphLink, MorphScope, MorphSource } from '../transition/morph';

/**
 * Tablo görünümü (giydirme b1, sahibinden düzeni): fotoğraf, başlık, kategoriye göre sütunlar,
 * fiyat, tarih, yer; marka, seri ve model başlığın altında. Bütün satır ilana gider (`RowPreview` tıklamayı başlık bağlantısına iletir). Dar ekranda
 * satır sıkı bir karta döner: fotoğraf solda, başlık, özet ve fiyat sağda.
 */
export async function ListingTable({
  items,
  columns,
  locale,
  timeZone,
  action,
  compare,
}: {
  readonly items: readonly ListingCard[];
  readonly columns: readonly TableColumn[];
  readonly locale: Locale;
  readonly timeZone: string;
  readonly action?: (card: ListingCard) => ReactNode;
  /** Karşılaştır onay kutusu (istemci adası). */
  readonly compare?: (card: ListingCard) => ReactNode;
}) {
  const t = await getTranslations('web');
  const { inTitle, cells } = splitColumns(columns);
  const missing = (
    <span className="text-muted-foreground" title={t('search.table.missing')}>
      –
    </span>
  );
  return (
    <RowPreview>
      {/* Geniş sütun takımı dar sonuç alanında kendi içinde kayar; sayfa yatay kaymaz. */}
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table
          className="w-full border-separate border-spacing-0 text-sm max-md:block"
          data-testid="search-results"
        >
          <caption className="sr-only">{t('search.table.caption')}</caption>
          <thead className="text-left text-xs text-muted-foreground max-md:hidden">
            <tr className="bg-muted/60">
              <th scope="col" className="w-28 min-w-28 p-2 font-medium">
                <span className="sr-only">{t('search.table.photo')}</span>
              </th>
              <th scope="col" className="min-w-48 p-2 font-medium">
                {t('search.table.title')}
              </th>
              {cells.map((column) => (
                <th key={column.key} scope="col" className="whitespace-nowrap p-2 font-medium">
                  {column.name}
                </th>
              ))}
              <th scope="col" className="p-2 text-right font-medium">
                {t('search.table.price')}
              </th>
              <th scope="col" className="p-2 font-medium">
                {t('search.table.place')}
                <span className="block font-normal">{t('search.table.date')}</span>
              </th>
            </tr>
          </thead>
          <tbody className="max-md:block">
            {items.map((card) => {
              const highlights = card.highlights;
              const photos = card.photos ?? (card.cover ? [card.cover] : []);
              const price = card.price ? formatMoney(card.price, locale) : t('listing.noPrice');
              const unitPrice = card.unitPrice
                ? t('search.table.unitPrice', {
                    price: formatMoney(card.unitPrice, locale, { trimZeros: true }),
                  })
                : null;
              const summary = columns
                .map((column) => cellText(card.summary?.[column.key], column, locale))
                .filter((text): text is string => text !== null);
              return (
                <MorphScope key={card.id} kind="listing" id={card.id}>
                  <tr
                    data-testid="listing-row"
                    data-row-link
                    data-preview={photos.join(' ') || undefined}
                    data-frame={highlights?.frame ? 'true' : undefined}
                    className={cn(
                      'cursor-pointer transition-colors hover:bg-muted/70 focus-within:bg-muted/70 motion-reduce:transition-none max-md:flex max-md:gap-3 max-md:p-2 [&>td]:border-t [&>td]:border-border max-md:[&>td]:border-0 max-md:border-t max-md:border-border max-md:first:border-t-0',
                      highlights?.frame && 'outline outline-2 -outline-offset-2 outline-accent',
                    )}
                  >
                    <td className="relative p-2 align-middle max-md:shrink-0 max-md:p-0">
                      {card.cover ? (
                        // Depodaki 320 px küçük görsel.
                        <MorphSource>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={card.cover}
                            alt=""
                            width={96}
                            height={72}
                            loading="lazy"
                            className="aspect-[4/3] w-24 max-w-none rounded-md bg-muted object-cover"
                          />
                        </MorphSource>
                      ) : (
                        <div aria-hidden className="aspect-[4/3] w-24 rounded-md bg-muted" />
                      )}
                      {card.hasVideo ? (
                        <VideoBadge
                          label={t('listing.video')}
                          className="pointer-events-none absolute bottom-3 left-3 rounded px-1 text-[10px]"
                        />
                      ) : null}
                      {/* Favori kalbi fotoğraf köşesinde: ayrı eylem sütunu yok, tablo dar alana sığar. */}
                      {action ? (
                        <div className="absolute right-0.5 top-0.5 z-10 origin-top-right scale-75 md:right-2.5 md:top-2.5">
                          {action(card)}
                        </div>
                      ) : null}
                    </td>
                    <td className="p-2 align-middle max-md:min-w-0 max-md:flex-1 max-md:p-0">
                      <MorphLink
                        href={{
                          pathname: '/listing/[slug]',
                          params: { slug: listingSlugParam(card.slug, card.id) },
                        }}
                        className={cn(
                          'line-clamp-2 rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          highlights?.bold ? 'font-extrabold' : 'font-medium',
                        )}
                        data-testid="listing-card"
                        data-row-target
                        data-bold={highlights?.bold ? 'true' : undefined}
                      >
                        {card.title}
                      </MorphLink>
                      {inTitle.some((column) => card.summary?.[column.key] !== undefined) ? (
                        <p className="mt-0.5 flex flex-wrap gap-x-1.5 text-xs text-muted-foreground max-md:hidden [&>span+span]:before:mr-1.5 [&>span+span]:before:content-['·']">
                          {inTitle.map((column) => {
                            const text = cellText(card.summary?.[column.key], column, locale);
                            return text === null ? null : (
                              <span key={column.key} data-column={column.key} title={column.name}>
                                {text}
                              </span>
                            );
                          })}
                        </p>
                      ) : null}
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        {compare ? <div className="relative z-10">{compare(card)}</div> : null}
                        {highlights?.urgent ? (
                          <Badge tone="primary" data-testid="listing-card-urgent">
                            {t('listing.urgent')}
                          </Badge>
                        ) : null}
                        {card.safePayment ? (
                          <Badge tone="trust">{t('listing.safePayment')}</Badge>
                        ) : null}
                        {card.store ? (
                          <Badge
                            tone="primary"
                            data-testid="listing-card-store"
                            title={t('listing.store')}
                          >
                            {card.store.name}
                          </Badge>
                        ) : null}
                      </div>
                      {/* Dar ekran: sütunlar tek satır özet, fiyat ve yer altında. */}
                      <p className="mt-1 truncate text-xs text-muted-foreground md:hidden">
                        {[...summary, ...(unitPrice ? [unitPrice] : [])].join(' · ')}
                      </p>
                      <p className="flex items-baseline justify-between gap-2 md:hidden">
                        <span
                          className={card.price ? 'font-bold text-price' : 'text-muted-foreground'}
                        >
                          {price}
                        </span>
                        <span className="truncate text-xs text-muted-foreground">
                          {card.place.join(', ')}
                        </span>
                      </p>
                    </td>
                    {cells.map((column) => (
                      <td
                        key={column.key}
                        className="whitespace-nowrap p-2 align-middle tabular-nums max-md:hidden"
                        data-column={column.key}
                      >
                        {cellText(card.summary?.[column.key], column, locale) ?? missing}
                      </td>
                    ))}
                    <td className="whitespace-nowrap p-2 text-right align-middle max-md:hidden">
                      <span
                        className={
                          card.price ? 'font-bold text-price' : 'text-xs text-muted-foreground'
                        }
                      >
                        {price}
                      </span>
                      {unitPrice ? (
                        <span
                          className="block text-xs tabular-nums text-muted-foreground"
                          data-testid="unit-price"
                        >
                          {unitPrice}
                        </span>
                      ) : null}
                    </td>
                    {/* Yer ve tarih tek hücrede: geniş sütun takımı dar alana sığar. */}
                    <td className="max-w-36 p-2 align-middle text-xs text-muted-foreground max-md:hidden">
                      <span className="block">
                        {card.place.length > 0 ? card.place.join(', ') : missing}
                      </span>
                      <span className="block whitespace-nowrap" data-column="date">
                        {card.publishedAt
                          ? formatDate(new Date(card.publishedAt), locale, timeZone)
                          : missing}
                      </span>
                    </td>
                  </tr>
                </MorphScope>
              );
            })}
          </tbody>
        </table>
      </div>
    </RowPreview>
  );
}
