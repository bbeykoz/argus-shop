import { Avatar, Badge, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Link } from '../../i18n/navigation';
import type { PublicStore } from '../../lib/stores';
import { Stars } from '../reviews/stars';
import { FollowButton } from './follow-button';
import { RatingBadge } from './rating-badge';
import { SellerLevelBadge } from './seller-level';
import { VerifiedTick } from './verified-tick';

/**
 * Mağaza sayfasının başlığı (giydirme d1): kapak; kapak yoksa en yeni ürünlerin fotoğraflarından
 * kolaj. Altta logo, ad, tik, puan, takipçi ve "Takip et".
 */
export async function StoreHeader({
  store,
  following,
  loginHref,
  readOnly,
}: {
  readonly store: PublicStore;
  readonly following: boolean;
  readonly loginHref?: string;
  readonly readOnly: boolean;
}) {
  const t = await getTranslations('web.storefront');
  const tPage = await getTranslations('web.storePage');
  const tReviews = await getTranslations('web.reviews');
  return (
    <Card className="flex flex-col gap-0 overflow-hidden p-0">
      <div className="relative h-40 w-full overflow-hidden bg-muted sm:h-56">
        {store.coverUrl ? (
          // İmzalı, süreli depo adresi.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={store.coverUrl}
            alt=""
            fetchPriority="high"
            decoding="async"
            className="h-full w-full object-cover"
          />
        ) : store.collage.length > 0 ? (
          <div aria-hidden className="flex h-full gap-1" data-testid="store-collage">
            {store.collage.map((photo) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={photo}
                src={photo}
                // 800 px görsel dört sütunda. `srcSet` verilince ön yükleme etiketi `href` taşımaz;
                // güvenlik taraması onu bütünlük özeti eksik dış kaynak sanıyordu (ZAP 90003).
                srcSet={`${photo} 800w`}
                sizes="25vw"
                alt=""
                decoding="async"
                className="h-full min-w-0 flex-1 object-cover"
              />
            ))}
          </div>
        ) : null}
        <div
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/60 to-transparent"
        />
      </div>
      <div className="flex flex-col gap-4 p-6 pt-0 sm:flex-row sm:items-end">
        <div className="relative -mt-12 w-fit rounded-2xl border-4 border-card-solid bg-card-solid">
          {store.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={store.logoUrl}
              alt=""
              width={96}
              height={96}
              className="h-24 w-24 rounded-xl object-cover"
            />
          ) : (
            <Avatar name={store.name} src={null} size={96} />
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold" data-testid="store-name">
              {store.name}
            </h1>
            {store.verified ? <VerifiedTick label={t('verified')} size={20} /> : null}
            <Badge tone="primary" data-testid="store-badge">
              {tPage('badge')}
            </Badge>
          </div>
          {store.rating !== null ? (
            <Link
              href={{
                pathname: '/store/[slug]',
                params: { slug: store.slug },
                query: { tab: 'reviews' },
              }}
              className="flex w-fit items-center gap-2 text-sm hover:underline"
              data-testid="store-rating"
            >
              <RatingBadge
                text={t('ratingShort', { value: store.rating })}
                label={t('rating', { value: store.rating })}
              />
              <Stars
                rating={store.rating}
                label={tReviews('starsLabel', { value: store.rating })}
              />
              <span className="text-muted-foreground">
                {tReviews('count', { count: store.reviewCount })}
              </span>
            </Link>
          ) : null}
          <SellerLevelBadge level={store.level} sales={store.sales} />
          <p className="text-sm text-muted-foreground">
            {[
              store.city,
              t('products', { count: store.listingCount }),
              store.fast ? t('fast') : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <FollowButton
          target={{ kind: 'store', slug: store.slug }}
          name={store.name}
          initial={following}
          followers={store.followers}
          loginHref={loginHref}
          readOnly={readOnly}
        />
      </div>
    </Card>
  );
}
