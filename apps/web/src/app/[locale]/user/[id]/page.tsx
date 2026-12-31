import { getMarketConfig } from '@argus/config';
import { decodeId } from '@argus/types';
import { Avatar, Badge, buttonVariants, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { CardGrid, ListingCard } from '../../../../components/listing/listing-card';
import { AwayNote } from '../../../../components/holiday/away-note';
import { FollowButton } from '../../../../components/store/follow-button';
import { getPathname, Link } from '../../../../i18n/navigation';
import { isUuid, type ListingCard as Card_, type Page } from '../../../../lib/listing-api';
import { api } from '../../../../server/api';
import { durationParts, type PublicProfile } from '../../../../lib/store';
import { pageContext } from '../../../../server/context';
import { SellerReviews } from '../../../../components/reviews/seller-reviews';
import { Stars } from '../../../../components/reviews/stars';
import { SellerLevelBadge } from '../../../../components/store/seller-level';
import { isReviewId, photosFilter, ratingFilter } from '../../../../lib/reviews';
import { loadSellerReviews } from '../../../../server/reviews';
import { currentUser } from '../../../../server/session';
import { loadFollowing } from '../../../../server/stores';

const loadProfile = cache(async (id: string): Promise<PublicProfile | null> => {
  // Geçersiz kimlik API'ye hiç gitmez (yol ekleme denemelerine karşı).
  if (!decodeId(id)) return null;
  const result = await api<PublicProfile>(`/v1/users/${id}`, { auth: false });
  return result.ok ? result.data : null;
});

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/user/[id]'>): Promise<Metadata> {
  const profile = await loadProfile((await params).id);
  return profile ? { title: profile.displayName } : {};
}

export default async function PublicProfilePage({
  params,
  searchParams,
}: PageProps<'/[locale]/user/[id]'>) {
  const profile = await loadProfile((await params).id);
  if (!profile) notFound();
  const t = await getTranslations('web.user');
  const tBadges = await getTranslations('profile.badges');
  const tListing = await getTranslations('web.listingPage');
  const { market, date, dateTime, locale } = await pageContext();
  const stats = profile.stats;
  // Satıcının marketinin kuralı (profil başka marketten görüntülenebilir).
  const sellerMarket = decodeId(profile.id)?.market;
  const minOrders = sellerMarket ? getMarketConfig(sellerMarket).storeStats.minOrders : null;
  const duration = (minutes: number) => t('stats.duration', durationParts(minutes));
  const query = await searchParams;
  const { cursor } = query;
  // Puan ve yorumlar (Faz 8i): yıldız süzgeci ve imleç sorguda (`rating`, `reviews`).
  const rating = ratingFilter(query.rating);
  const photos = photosFilter(query.photos);
  const reviewsCursor = isReviewId(query.reviews) ? query.reviews : undefined;
  const target = { kind: 'seller', id: profile.id } as const;
  const [reviews, me, following] = await Promise.all([
    loadSellerReviews(profile.id, rating, reviewsCursor, photos),
    currentUser(),
    loadFollowing(target),
  ]);
  // Takip yalnızca kendi marketinde (ADR-0133); girişsiz kullanıcı girişten sonra buraya döner.
  const login = me
    ? undefined
    : getPathname({
        href: {
          pathname: '/login',
          query: {
            next: getPathname({
              href: { pathname: '/user/[id]', params: { id: profile.id } },
              locale,
            }),
          },
        },
        locale,
      });
  const tReviews = await getTranslations('web.reviews');
  const listings = await api<Page<Card_>>(
    `/v1/users/${profile.id}/listings${isUuid(cursor) ? `?cursor=${cursor}` : ''}`,
    { auth: false },
  );
  const items = listings.ok ? listings.data.items : [];

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-10">
      <Card className="flex flex-col gap-6 sm:flex-row sm:items-center">
        <Avatar name={profile.displayName} src={profile.avatarUrl} size={96} />
        <div className="flex flex-1 flex-col gap-2">
          <h1 className="text-2xl font-bold" data-testid="public-name">
            {profile.displayName}
          </h1>
          {profile.type === 'BUSINESS' ? <Badge tone="primary">{t('business')}</Badge> : null}
          {profile.presence ? (
            <p className="flex items-center gap-2 text-sm" data-testid="store-presence">
              <span
                aria-hidden
                className={
                  profile.presence.online
                    ? 'h-2 w-2 rounded-full bg-trust'
                    : 'h-2 w-2 rounded-full bg-muted-foreground'
                }
              />
              {profile.presence.online
                ? t('online')
                : profile.presence.lastSeenAt
                  ? t('lastSeen', { time: dateTime(profile.presence.lastSeenAt) })
                  : t('offline')}
            </p>
          ) : null}
          <p className="text-sm text-muted-foreground">
            {t('memberSince', { date: date(profile.memberSince) })}
          </p>
          {stats.rating !== null ? (
            <a
              href="#reviews"
              className="flex items-center gap-2 text-sm hover:underline"
              data-testid="profile-rating"
            >
              <Stars
                rating={stats.rating}
                label={tReviews('starsLabel', { value: stats.rating })}
              />
              <span className="font-semibold">{tReviews('average', { value: stats.rating })}</span>
              <span className="text-muted-foreground">
                {tReviews('count', { count: stats.reviewCount })}
              </span>
            </a>
          ) : null}
          <SellerLevelBadge level={stats.level} sales={stats.totalSales} />
          {profile.store ? (
            <Link
              href={{ pathname: '/store/[slug]', params: { slug: profile.store.slug } }}
              className={buttonVariants({
                variant: 'outline',
                size: 'sm',
                className: 'self-start',
              })}
              data-testid="profile-store"
            >
              {tListing('sellerStore', { name: profile.store.name })}
            </Link>
          ) : (
            <FollowButton
              target={target}
              name={profile.displayName}
              initial={following}
              followers={profile.followers}
              loginHref={login}
              readOnly={me?.id === profile.id || sellerMarket !== (me?.market ?? market)}
            />
          )}
          {profile.bio ? <p className="whitespace-pre-line text-sm">{profile.bio}</p> : null}
        </div>
        <div className="flex flex-col items-center rounded-xl bg-trust-muted px-6 py-4">
          <p className="text-3xl font-bold text-trust">{profile.trustScore}</p>
          <p className="text-xs font-medium">{t('trustScore')}</p>
        </div>
      </Card>
      {profile.awayUntil ? <AwayNote kind="seller" until={date(profile.awayUntil)} /> : null}
      <Card className="flex flex-col gap-3">
        <h2 className="font-semibold">{t('badges')}</h2>
        <ul className="flex flex-wrap gap-2" data-testid="public-badges">
          {profile.badges.map((badge) => (
            <li key={badge}>
              <Badge tone={badge === 'newMember' ? 'accent' : 'trust'}>{tBadges(badge)}</Badge>
            </li>
          ))}
        </ul>
      </Card>
      <Card className="flex flex-col gap-3" data-testid="store-stats">
        <div className="flex flex-col">
          <h2 className="font-semibold">{t('stats.title')}</h2>
          <p className="text-xs text-muted-foreground">
            {t('stats.window', { days: stats.windowDays })}
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="flex flex-col rounded-md border border-border p-3">
            <dt className="text-xs text-muted-foreground">{t('stats.completedSales')}</dt>
            <dd className="text-xl font-bold" data-testid="stat-completed">
              {t('stats.count', { count: stats.completedSales })}
            </dd>
          </div>
          <div className="flex flex-col rounded-md border border-border p-3">
            <dt className="text-xs text-muted-foreground">{t('stats.successRate')}</dt>
            <dd className="text-xl font-bold" data-testid="stat-success">
              {stats.successRate === null
                ? t('stats.notEnough')
                : t('stats.rate', { rate: stats.successRate })}
            </dd>
          </div>
          <div className="flex flex-col rounded-md border border-border p-3">
            <dt className="text-xs text-muted-foreground">{t('stats.digitalDelivery')}</dt>
            <dd className="text-xl font-bold" data-testid="stat-digital">
              {stats.digitalDeliveryMinutes === null
                ? t('stats.notEnough')
                : duration(stats.digitalDeliveryMinutes)}
            </dd>
          </div>
          <div className="flex flex-col rounded-md border border-border p-3">
            <dt className="text-xs text-muted-foreground">{t('stats.shipping')}</dt>
            <dd className="text-xl font-bold" data-testid="stat-shipping">
              {stats.shippingMinutes === null
                ? t('stats.notEnough')
                : duration(stats.shippingMinutes)}
            </dd>
          </div>
        </dl>
        {minOrders ? (
          <p className="text-xs text-muted-foreground">{t('stats.hint', { min: minOrders })}</p>
        ) : null}
      </Card>
      {reviews && sellerMarket ? (
        <SellerReviews
          page={reviews}
          target={{ pathname: '/user/[id]', params: { id: profile.id } }}
          rating={rating}
          photos={photos}
          minCount={getMarketConfig(sellerMarket).reviews.minCount}
          canReport={me !== null && me.id !== profile.id}
          date={date}
        />
      ) : null}
      <section aria-labelledby="seller-listings" className="flex flex-col gap-3">
        <h2 id="seller-listings" className="text-xl font-bold">
          {t('listings')}
        </h2>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="seller-no-listings">
            {t('noListings')}
          </p>
        ) : (
          <CardGrid testId="seller-listings">
            {items.map((card) => (
              <li key={card.id}>
                <ListingCard card={card} locale={locale} />
              </li>
            ))}
          </CardGrid>
        )}
        {listings.ok && listings.data.nextCursor ? (
          <Link
            href={{
              pathname: '/user/[id]',
              params: { id: profile.id },
              query: { cursor: listings.data.nextCursor },
            }}
            className={buttonVariants({ variant: 'outline', className: 'self-center' })}
          >
            {t('moreListings')}
          </Link>
        ) : null}
      </section>
    </div>
  );
}
