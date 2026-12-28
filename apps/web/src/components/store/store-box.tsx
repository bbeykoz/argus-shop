import { Avatar, buttonVariants, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Link } from '../../i18n/navigation';
import type { PublicStore } from '../../lib/stores';
import { FollowButton } from './follow-button';
import { RatingBadge } from './rating-badge';
import { SellerLevelBadge } from './seller-level';
import { VerifiedTick } from './verified-tick';

/**
 * İlan sayfasındaki mağaza kutusu (giydirme d1, trendyol deseni): ad, tik, puan rozeti,
 * takipçi ve "Takip et", "Satıcıya soru sor", "Mağazaya git". Etkin mağazanın ilanında satıcı
 * kartının yerini alır.
 */
export async function StoreBox({
  store,
  following,
  loginHref,
  readOnly,
  askHref,
}: {
  readonly store: PublicStore;
  readonly following: boolean;
  readonly loginHref?: string;
  /** Kendi mağazası ya da başka marketin kullanıcısı: takip düğmesi yok. */
  readonly readOnly: boolean;
  /** Mesaj kutusu (ya da giriş); mesaj yazılamıyorsa boş. */
  readonly askHref?: string;
}) {
  const t = await getTranslations('web.storefront');
  const tReviews = await getTranslations('web.reviews');
  const href = { pathname: '/store/[slug]', params: { slug: store.slug } } as const;
  return (
    <Card className="flex flex-col gap-3" data-testid="store-box">
      <h2 className="sr-only">{t('seller')}</h2>
      <div className="flex items-center gap-3 rounded-lg bg-info/10 p-3">
        <Avatar name={store.name} src={store.logoUrl} size={48} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {/* Dar sütunda puan alta iner, mağaza adı kesilmez. */}
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="flex min-w-0 max-w-full items-center gap-1.5">
              <Link
                href={href}
                className="truncate font-bold hover:underline"
                data-testid="seller-store"
              >
                {store.name}
              </Link>
              {store.verified ? <VerifiedTick label={t('verified')} size={16} /> : null}
            </span>
            {store.rating !== null ? (
              <Link
                href={{ ...href, query: { tab: 'reviews' } }}
                className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground hover:underline"
                data-testid="store-box-rating"
              >
                <RatingBadge
                  text={t('ratingShort', { value: store.rating })}
                  label={t('rating', { value: store.rating })}
                />
                {tReviews('count', { count: store.reviewCount })}
              </Link>
            ) : null}
          </p>
          <p className="text-xs text-muted-foreground">
            {[
              store.city,
              t('products', { count: store.listingCount }),
              store.fast ? t('fast') : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      </div>
      <SellerLevelBadge level={store.level} sales={store.sales} />
      <FollowButton
        target={{ kind: 'store', slug: store.slug }}
        name={store.name}
        initial={following}
        followers={store.followers}
        loginHref={loginHref}
        readOnly={readOnly}
      />
      {askHref ? (
        <a
          href={askHref}
          className="flex items-center justify-between border-t border-border pt-3 text-sm font-medium hover:underline"
          data-testid="store-ask"
        >
          {t('ask')}
          <span aria-hidden>›</span>
        </a>
      ) : null}
      <Link
        href={href}
        className={buttonVariants({ variant: 'outline', className: 'rounded-full' })}
        data-testid="store-visit"
      >
        {t('visit')}
      </Link>
    </Card>
  );
}
