import { columnsForCategoryKey, hasBodyParts, isBodyPartKey } from '@argus/config';
import { formatPrice } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { Badge, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { bodyStates } from '../../lib/body-parts';
import { keyFacts } from '../../lib/key-facts';
import type { DisplayAttribute, ListingView } from '../../lib/listing-api';
import { BodyDiagram } from '../listing/body-diagram';
import { bodyDiagramLabels } from '../listing/body-diagram-labels';
import { attributeText } from '../listing/listing-preview';
import { DetailTabs, type DetailTab } from './detail-tabs';
import { EquipmentGrid } from './equipment-grid';
import { InfoTable, type InfoRow } from './info-table';
import { KeyFacts } from './key-facts';
import { PriceHistory } from './price-history';
import { PrintButton } from './print-button';
import { StickySummary } from './sticky-summary';

const PRICE_ID = 'detail-price';

/** Çoklu seçim alanı tüm seçenekleriyle geldiyse donanım ızgarasına gider. */
const isGrid = (a: DisplayAttribute) => a.type === 'MULTISELECT' && (a.options?.length ?? 0) > 0;

/**
 * Vasıta ve emlak ilan sayfası (giydirme b2, ADR-0096; sahibinden deseni): solda galeri ve öne
 * çıkan bilgiler, ortada fiyat (+ fiyat geçmişi), yer ve "İlan Bilgileri", sağda eylemler ve
 * satıcı; galerinin altında sekmeler (Açıklama / Konum / Teknik Özellikler) ve sorular. Fiyat bloğu
 * ekrandan çıkınca üstte özet çubuğu.
 */
export async function ClassifiedDetail({
  listing,
  locale,
  timeZone,
  date,
  gallery,
  actions,
  seller,
  map,
  aside,
  questions,
  insight,
  loan,
}: {
  readonly listing: ListingView;
  readonly locale: Locale;
  readonly timeZone: string;
  readonly date: (value: string) => string;
  readonly gallery: ReactNode;
  /** Sağ sütun: eylem kartı ve satıcı kartı. */
  readonly actions: ReactNode;
  readonly seller: ReactNode;
  /** Konum sekmesindeki harita (yoksa yalnızca yer yazısı). */
  readonly map: ReactNode;
  /** Sağ sütunun altı (reklam alanı). */
  readonly aside?: ReactNode;
  /** Soru-Cevap bölümü. */
  readonly questions?: ReactNode;
  /** Fiyat göstergesi ve kredi hesaplama (rakip 1). */
  readonly insight?: ReactNode;
  readonly loan?: ReactNode;
}) {
  const t = await getTranslations('web.detail');
  const tListing = await getTranslations('web.listing');
  const tBody = await getTranslations('web.body');
  const tDelivery = await getTranslations('listing.delivery');
  const yesNo = (value: boolean) => (value ? tListing('yes') : tListing('no'));
  const text = (a: DisplayAttribute) => attributeText(a, locale, yesNo, date);

  const path = listing.category.path;
  const root = path[0]?.key ?? '';
  const leaf = path.at(-1)?.key ?? '';
  const equipment = listing.attributes.filter(isGrid);
  const showBody = hasBodyParts(leaf);
  const plain = listing.attributes.filter((a) => !isGrid(a) && !isBodyPartKey(a.key));
  const price = listing.price ? formatPrice(listing.price, locale) : tListing('noPrice');
  const facts = columnsForCategoryKey(root)
    .map((column) => listing.attributes.find((a) => a.key === column.key))
    .filter((a): a is DisplayAttribute => !!a)
    .map(text);
  const highlights = keyFacts(root, plain).map((a) => ({
    key: a.key,
    name: a.name,
    value: text(a),
  }));
  const place = listing.location
    ? [...listing.location.path.map((p) => p.name), listing.location.neighborhood].filter(Boolean)
    : [];

  const rows: InfoRow[] = [
    // Kısa ilan numarası: kimliğin ilk sekiz hanesi (tam kimlik adres çubuğunda).
    {
      key: 'listingNo',
      name: t('listingNo'),
      value: listing.id.slice(0, 8).toUpperCase(),
      strong: true,
    },
    ...(listing.publishedAt
      ? [{ key: 'date', name: t('date'), value: date(listing.publishedAt) }]
      : []),
    ...plain.map((a) => ({ key: a.key, name: a.name, value: text(a) })),
  ];

  const tabs: DetailTab[] = [
    {
      id: 'description',
      label: t('tabs.description'),
      content: (
        <p
          className="whitespace-pre-line break-words text-sm leading-relaxed"
          data-testid="detail-description"
        >
          {listing.description}
        </p>
      ),
    },
  ];
  if (listing.location) {
    tabs.push({
      id: 'location',
      label: t('tabs.location'),
      content: (
        <div className="flex flex-col gap-3">
          <p className="text-sm font-medium">{place.join(', ')}</p>
          {map}
        </div>
      ),
    });
  }
  if (equipment.length > 0 || showBody) {
    tabs.push({
      id: 'specs',
      label: t('tabs.specs'),
      content: (
        <div className="flex flex-col gap-8">
          {equipment.map((a) => (
            <EquipmentGrid
              key={a.key}
              attribute={a}
              labels={{ has: t('has'), hasNot: t('hasNot') }}
            />
          ))}
          {showBody ? (
            <section className="flex flex-col gap-3" aria-labelledby="detail-body">
              <h3 id="detail-body" className="font-semibold">
                {tBody('title')}
              </h3>
              <BodyDiagram
                states={bodyStates(
                  Object.fromEntries(listing.attributes.map((a) => [a.key, a.value])),
                )}
                labels={bodyDiagramLabels(tBody)}
              />
            </section>
          ) : null}
        </div>
      ),
    });
  }

  return (
    <div className="flex flex-col gap-6" data-testid="classified-detail">
      <StickySummary
        targetId={PRICE_ID}
        title={listing.title}
        price={price}
        facts={facts}
        seller={listing.seller.store?.name ?? listing.seller.displayName}
      />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="min-w-0 flex-1 text-2xl font-bold" data-testid="preview-title">
          {listing.title}
        </h1>
        <div className="print:hidden">
          <PrintButton label={t('print')} />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_auto_1fr] xl:grid-cols-[minmax(0,6fr)_minmax(0,5fr)_20rem] xl:grid-rows-[auto_1fr]">
        <div className="flex min-w-0 flex-col gap-4 lg:col-start-1">
          {gallery}
          <KeyFacts facts={highlights} />
        </div>

        <Card className="flex min-w-0 flex-col gap-5 self-start lg:col-start-1 xl:col-start-2 xl:row-start-1">
          <div id={PRICE_ID} className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <p
                className={
                  listing.price
                    ? 'text-3xl font-bold tracking-tight text-price'
                    : 'text-lg font-semibold text-muted-foreground'
                }
                data-testid="preview-price"
              >
                {price}
              </p>
              {listing.priceHistory && listing.priceHistory.length > 1 && listing.price ? (
                <PriceHistory
                  points={listing.priceHistory}
                  currency={listing.price.currency}
                  locale={locale}
                  timeZone={timeZone}
                />
              ) : null}
            </div>
            {listing.previousPrice ? (
              <p className="text-sm text-muted-foreground line-through">
                {formatPrice(listing.previousPrice, locale)}
              </p>
            ) : null}
            {loan}
            {place.length > 0 ? (
              <p
                className="flex items-center gap-1.5 text-sm text-info-foreground"
                data-testid="detail-place"
              >
                <svg aria-hidden viewBox="0 0 20 20" width={14} height={14} fill="currentColor">
                  <path d="M10 1.5a6 6 0 0 0-6 6c0 4.4 6 11 6 11s6-6.6 6-11a6 6 0 0 0-6-6Zm0 8.2a2.2 2.2 0 1 1 0-4.4 2.2 2.2 0 0 1 0 4.4Z" />
                </svg>
                {place.join(' › ')}
              </p>
            ) : null}
            <ul className="flex flex-wrap gap-2">
              {listing.safePayment ? (
                <li>
                  <Badge tone="trust">{tListing('safePayment')}</Badge>
                </li>
              ) : null}
              {listing.negotiable ? (
                <li>
                  <Badge>{tListing('negotiable')}</Badge>
                </li>
              ) : null}
              {listing.swap ? (
                <li>
                  <Badge>{tListing('swap')}</Badge>
                </li>
              ) : null}
              {listing.delivery.map((option) => (
                <li key={option}>
                  <Badge>{tDelivery(option)}</Badge>
                </li>
              ))}
            </ul>
          </div>
          {insight}
          <InfoTable title={t('info')} rows={rows} />
        </Card>

        <aside className="flex flex-col gap-4 lg:col-start-2 lg:row-span-3 lg:row-start-1 xl:col-start-3 xl:row-span-2">
          <div className="print:hidden">{actions}</div>
          {seller}
          <div className="print:hidden">{aside}</div>
        </aside>

        <div className="flex min-w-0 flex-col gap-6 lg:col-start-1 xl:col-span-2 xl:row-start-2">
          <Card className="min-w-0">
            <DetailTabs tabs={tabs} label={t('tabs.label')} />
          </Card>
          {questions}
        </div>
      </div>
    </div>
  );
}
