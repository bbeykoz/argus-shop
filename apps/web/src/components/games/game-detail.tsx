import { deliveryParts, formatNumber, formatPrice } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { Badge, Card } from '@argus/ui';
import { getNow, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { daysLeft, detailTiles, skinOfListing } from '../../lib/game-detail';
import type { GameTile } from '../../lib/games';
import type { PublicListing } from '../../lib/listing-api';
import { DetailTabs } from '../detail/detail-tabs';
import { InfoTable, type InfoRow } from '../detail/info-table';
import { StickySummary } from '../detail/sticky-summary';
import { attributeText } from '../listing/listing-preview';
import { Glyph } from '../world/glyph';
import { MorphTarget } from '../transition/morph';
import { DeliveryBadge } from './delivery-badge';
import { GamePoster } from './game-poster';
import { WearBar } from './wear-bar';

const PRICE_ID = 'game-price';
const SAFE_STEPS = ['pay', 'deliver', 'check', 'release'] as const;

/**
 * Oyun ilanı sayfası (giydirme e3, ADR-0108; itemci deseni): solda fotoğraf ya da oyunun afişi,
 * ortada başlık, bilgi tablosu ve simgeli kutucuklar, sağda fiyat, eylemler ve satıcı. Fotoğraf ve
 * bilginin altında Açıklama, Değerlendirme, Güvenli Ticaret ve Soru-Cevap sekmeleri.
 */
export async function GameDetail({
  listing,
  game,
  gameHref,
  locale,
  date,
  gallery,
  actions,
  seller,
  reviews,
  questions,
  similar,
  aside,
  summaryAction,
}: {
  readonly listing: PublicListing;
  /** İlanın oyunu ya da platformu; seçilmemişse null. */
  readonly game: Pick<GameTile, 'value' | 'name' | 'imageUrl'> | null;
  /** Oyunun bu türdeki ilanları. */
  readonly gameHref: string | null;
  readonly locale: Locale;
  readonly date: (value: string) => string;
  /** Fotoğraflar; ilan fotoğrafsızsa afiş çizilir. */
  readonly gallery: ReactNode;
  readonly actions: ReactNode;
  readonly seller: ReactNode;
  /** Satıcının yorumları; okunamadıysa null (sekme çizilmez). */
  readonly reviews: ReactNode;
  /** Soru-Cevap; `count` sekme adındadır. */
  readonly questions: { readonly count: number; readonly content: ReactNode } | null;
  /** Benzer ilanlar: sekmelerin altında. */
  readonly similar?: ReactNode;
  readonly aside?: ReactNode;
  readonly summaryAction?: ReactNode;
}) {
  const [t, tDetail, tListing, tDelivery, now] = await Promise.all([
    getTranslations('web.games.detail'),
    getTranslations('web.detail'),
    getTranslations('web.listing'),
    getTranslations('web.games.delivery'),
    getNow(),
  ]);
  const yesNo = (value: boolean) => tListing(value ? 'yes' : 'no');
  const price = listing.price ? formatPrice(listing.price, locale) : tListing('noPrice');
  const type = listing.category.path.at(-1)!;
  const time = listing.deliveryTime ?? null;
  const left = listing.status === 'ACTIVE' ? daysLeft(listing.expiresAt, now) : null;
  const stock = listing.status === 'ACTIVE' ? (listing.digitalStock ?? null) : null;
  const deliveryType = listing.attributes.find((a) => a.key === 'deliveryType')?.label ?? null;
  const tiles = detailTiles(listing.attributes);
  const skin = skinOfListing(listing.attributes);

  const rows: InfoRow[] = [
    ...(listing.number
      ? [
          {
            key: 'listingNo',
            name: tDetail('listingNo'),
            value: String(listing.number),
            strong: true,
          },
        ]
      : []),
    ...(deliveryType ? [{ key: 'delivery', name: t('delivery'), value: deliveryType }] : []),
    ...(time && time.medianSeconds !== null
      ? [
          {
            key: 'deliveryTime',
            name: t('deliveryTime'),
            value: tDelivery('time', deliveryParts(time.medianSeconds)),
          },
        ]
      : []),
    ...(listing.publishedAt
      ? [{ key: 'date', name: tDetail('date'), value: date(listing.publishedAt) }]
      : []),
    { key: 'updated', name: t('updated'), value: date(listing.updatedAt) },
    ...(left === null
      ? []
      : [{ key: 'remaining', name: t('remaining'), value: t('days', { count: left }) }]),
  ];

  return (
    <div className="flex flex-col gap-6" data-testid="game-detail">
      <StickySummary
        targetId={PRICE_ID}
        title={listing.title}
        price={price}
        facts={[game?.name, type.name].filter((fact): fact is string => Boolean(fact))}
        seller={listing.seller.store?.name ?? listing.seller.displayName}
        photo={listing.photos[0]?.thumb ?? null}
        action={summaryAction}
      />
      <div className="grid grid-cols-1 gap-6 md:grid-cols-[15rem_minmax(0,1fr)] xl:grid-cols-[19rem_minmax(0,1fr)_21rem] xl:grid-rows-[auto_1fr]">
        <div className="min-w-0">
          {listing.photos.length > 0 ? (
            gallery
          ) : (
            <MorphTarget kind="listing" id={listing.id}>
              <GamePoster
                game={game ?? { value: 'other', name: type.name, imageUrl: null }}
                locale={locale}
                eager
                className="game-hub-poster mx-auto w-full max-w-[13rem] md:max-w-none"
              />
            </MorphTarget>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <div className="flex flex-col gap-3">
            <ul className="flex flex-wrap gap-2">
              {game && gameHref ? (
                <li>
                  <a
                    href={gameHref}
                    className="game-detail-tag focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    data-testid="game-link"
                  >
                    {t('gameLink', { game: game.name, type: type.name })}
                  </a>
                </li>
              ) : null}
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
            </ul>
            <h1
              className="text-2xl font-extrabold leading-tight [overflow-wrap:anywhere] sm:text-3xl"
              data-testid="preview-title"
            >
              {listing.title}
            </h1>
            {time ? <DeliveryBadge time={time} /> : null}
          </div>
          {skin ? <WearBar skin={skin} locale={locale} /> : null}
          {tiles.length > 0 ? (
            <dl className="game-facts" data-testid="game-facts">
              {tiles.map(({ icon, attribute }) => (
                <div key={attribute.key} className="game-fact" data-fact={attribute.key}>
                  <span className="game-fact-icon">
                    <Glyph name={icon} className="size-5" />
                  </span>
                  <dt className="text-xs text-muted-foreground">{attribute.name}</dt>
                  <dd className="text-sm font-bold [overflow-wrap:anywhere]">
                    {attributeText(attribute, locale, yesNo, date)}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
          <Card>
            <InfoTable title={tDetail('info')} rows={rows} />
          </Card>
        </div>

        <aside className="flex min-w-0 flex-col gap-4 md:col-span-2 xl:col-span-1 xl:col-start-3 xl:row-span-2 xl:row-start-1">
          <Card className="flex flex-col gap-2" id={PRICE_ID}>
            <p
              className={
                listing.price
                  ? 'text-3xl font-black tabular-nums text-price'
                  : 'text-lg font-semibold text-muted-foreground'
              }
              data-testid="preview-price"
            >
              {price}
            </p>
            {listing.previousPrice ? (
              <p className="text-sm text-muted-foreground line-through">
                {formatPrice(listing.previousPrice, locale)}
              </p>
            ) : null}
            {stock === null ? null : (
              <p
                className={
                  stock > 0
                    ? 'text-sm font-semibold text-trust'
                    : 'text-sm font-semibold text-danger'
                }
                data-testid="game-stock"
                data-stock={stock}
              >
                {t('stock', { count: stock, shown: formatNumber(stock, locale) })}
              </p>
            )}
          </Card>
          <div className="print:hidden">{actions}</div>
          {seller}
          <div className="print:hidden">{aside}</div>
        </aside>
        <div className="flex min-w-0 flex-col gap-6 md:col-span-2 xl:col-start-1 xl:row-start-2">
          <Card>
            <DetailTabs
              label={tDetail('tabs.label')}
              tabs={[
                {
                  id: 'description',
                  label: tDetail('tabs.description'),
                  content: (
                    <p
                      className="whitespace-pre-line text-sm leading-relaxed [overflow-wrap:anywhere]"
                      data-testid="detail-description"
                    >
                      {listing.description}
                    </p>
                  ),
                },
                ...(reviews ? [{ id: 'reviews', label: t('tabs.reviews'), content: reviews }] : []),
                {
                  id: 'safe',
                  label: t('tabs.safe'),
                  content: (
                    <div className="flex flex-col gap-4" data-testid="safe-trade">
                      {listing.safePayment ? (
                        <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                          {SAFE_STEPS.map((step, index) => (
                            <li key={step} className="game-step">
                              <span aria-hidden className="game-step-number">
                                {index + 1}
                              </span>
                              <strong className="text-sm">{t(`safe.${step}.title`)}</strong>
                              <span className="text-xs text-muted-foreground">
                                {t(`safe.${step}.text`)}
                              </span>
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <p className="text-sm">{t('safe.none')}</p>
                      )}
                      <p className="text-sm text-muted-foreground">{t('safe.warning')}</p>
                    </div>
                  ),
                },
                ...(questions
                  ? [
                      {
                        id: 'questions',
                        label: t('tabs.questions', { count: questions.count }),
                        content: questions.content,
                      },
                    ]
                  : []),
              ]}
            />
          </Card>
          {similar}
        </div>
      </div>
    </div>
  );
}
