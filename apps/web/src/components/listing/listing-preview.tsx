import { formatMoney, formatNumber } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { Badge, Card } from '@argus/ui';
import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import type { DisplayAttribute, ListingView, PhotoView } from '../../lib/listing-api';

/** Alan değerinin metni: seçenek etiketi, sayı (birimle), evet/hayır, tarih. */
export function attributeText(
  attribute: DisplayAttribute,
  locale: Locale,
  yesNo: (value: boolean) => string,
  date: (value: string) => string,
): string {
  if (attribute.label !== null) return attribute.label;
  const { value } = attribute;
  if (typeof value === 'boolean') return yesNo(value);
  if (typeof value === 'number') {
    const number = formatNumber(value, locale);
    return attribute.unit ? `${number} ${attribute.unit}` : number;
  }
  if (attribute.type === 'DATE' && typeof value === 'string') return date(value);
  return Array.isArray(value) ? value.join(', ') : String(value);
}

/**
 * İlanın içerik görünümü: fotoğraflar, başlık, fiyat, alanlar, açıklama, konum ve teslimat.
 * Sihirbazın önizlemesi; ilan sayfası galeriyi (`media`) kendisi verir ve başlık `h1` olur.
 * Açıklama düz metin olarak çizilir (HTML yorumlanmaz).
 */
export async function ListingPreview({
  listing,
  photos,
  date,
  media,
  page = false,
}: {
  readonly listing: Omit<ListingView, 'seller' | 'slug'>;
  readonly photos: readonly PhotoView[];
  readonly date: (value: string) => string;
  readonly media?: ReactNode;
  /** İlan sayfası: başlık sayfanın ana başlığıdır. */
  readonly page?: boolean;
}) {
  const Heading = page ? 'h1' : 'h2';
  const t = await getTranslations('web.listing');
  const tDelivery = await getTranslations('listing.delivery');
  const locale = (await getLocale()) as Locale;
  const [cover, ...rest] = photos;
  const yesNo = (value: boolean) => (value ? t('yes') : t('no'));

  return (
    <Card className="flex flex-col gap-6" data-testid="listing-preview">
      {media ?? null}
      {media ? null : cover ? (
        <div className="flex flex-col gap-2">
          {/* Depodaki işlenmiş görseller (WebP, boyutlu); next/image optimizasyonu gerekmez. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={cover.medium}
            srcSet={`${cover.thumb} 320w, ${cover.medium} 800w, ${cover.large} 1600w`}
            sizes="(min-width: 1024px) 800px, 100vw"
            width={cover.width}
            height={cover.height}
            alt={listing.title}
            className="max-h-[28rem] w-full rounded-lg bg-muted object-contain"
          />
          {rest.length > 0 ? (
            <ul className="flex gap-2 overflow-x-auto">
              {rest.map((photo, index) => (
                <li key={photo.id} className="shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.thumb}
                    width={96}
                    height={96}
                    loading="lazy"
                    alt={t('photoAlt', { title: listing.title, index: index + 2 })}
                    className="h-24 w-24 rounded-md object-cover"
                  />
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : (
        <p className="rounded-lg bg-muted p-6 text-center text-sm text-muted-foreground">
          {t('noPhotos')}
        </p>
      )}

      <div className="flex flex-col gap-2">
        {/* İlan sayfasında kategori yolu sayfanın üstündeki gezinme çubuğundadır. */}
        {page ? null : (
          <p className="text-xs text-muted-foreground">
            {listing.category.path.map((c) => c.name).join(' › ')}
          </p>
        )}
        <Heading className="text-2xl font-bold" data-testid="preview-title">
          {listing.title}
        </Heading>
        <div className="flex flex-wrap items-baseline gap-3">
          {listing.price ? (
            <p className="text-2xl font-bold text-accent" data-testid="preview-price">
              {formatMoney(listing.price, locale)}
            </p>
          ) : (
            <p className="text-lg font-semibold text-muted-foreground">{t('noPrice')}</p>
          )}
          {listing.previousPrice ? (
            <p className="text-sm text-muted-foreground line-through">
              {formatMoney(listing.previousPrice, locale)}
            </p>
          ) : null}
        </div>
        <ul className="flex flex-wrap gap-2">
          {listing.safePayment ? (
            <li>
              <Badge tone="trust">{t('safePayment')}</Badge>
            </li>
          ) : null}
          {listing.negotiable ? (
            <li>
              <Badge>{t('negotiable')}</Badge>
            </li>
          ) : null}
          {listing.swap ? (
            <li>
              <Badge>{t('swap')}</Badge>
            </li>
          ) : null}
          {listing.delivery.map((option) => (
            <li key={option}>
              <Badge>{tDelivery(option)}</Badge>
            </li>
          ))}
        </ul>
      </div>

      {listing.attributes.length > 0 ? (
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {listing.attributes.map((attribute) => (
            <div
              key={attribute.key}
              className="flex justify-between gap-3 border-b border-border py-1.5"
            >
              <dt className="text-muted-foreground">{attribute.name}</dt>
              <dd className="text-right font-medium">
                {attributeText(attribute, locale, yesNo, date)}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      <section className="flex flex-col gap-2">
        <h3 className="font-semibold">{t('description')}</h3>
        <p className="whitespace-pre-line break-words text-sm leading-relaxed">
          {listing.description}
        </p>
      </section>

      {listing.location ? (
        <p className="text-sm">
          {t('location', {
            place: [...listing.location.path.map((p) => p.name), listing.location.neighborhood]
              .filter(Boolean)
              .join(', '),
          })}
        </p>
      ) : null}
    </Card>
  );
}
