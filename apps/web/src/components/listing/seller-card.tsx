import { Avatar, Badge, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Link } from '../../i18n/navigation';
import type { SellerView } from '../../lib/listing-api';
import { Stars } from '../reviews/stars';
import { SellerLevelBadge } from '../store/seller-level';

/** İlan sayfasındaki satıcı kartı: güven puanı, rozetler ve diğer ilanlarına bağlantı. */
export async function SellerCard({
  seller,
  date,
  follow,
}: {
  readonly seller: SellerView;
  readonly date: (value: string) => string;
  /** Takip düğmesi (ADR-0133); kendi ilanında ve başka markette yok. */
  readonly follow?: ReactNode;
}) {
  const t = await getTranslations('web.listingPage');
  const tUser = await getTranslations('web.user');
  const tBadges = await getTranslations('profile.badges');
  const tReviews = await getTranslations('web.reviews');
  const rating = seller.stats?.rating ?? null;
  const profile = { pathname: '/user/[id]', params: { id: seller.id } } as const;
  return (
    <Card className="flex flex-col gap-3" data-testid="seller-card">
      <h2 className="text-sm font-semibold text-muted-foreground">{t('seller')}</h2>
      <div className="flex items-center gap-3">
        <Avatar name={seller.displayName} src={seller.avatarUrl} size={48} />
        <div className="flex min-w-0 flex-1 flex-col">
          <Link href={profile} className="truncate font-semibold hover:underline">
            {seller.displayName}
          </Link>
          <p className="text-xs text-muted-foreground">
            {tUser('memberSince', { date: date(seller.memberSince) })}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-center rounded-lg bg-trust-muted px-3 py-1">
          <span className="text-lg font-bold text-trust">{seller.trustScore}</span>
          <span className="whitespace-nowrap text-[10px] font-medium">{tUser('trustScore')}</span>
        </div>
      </div>
      {/* Puan kendi satırında: dar kutuda güven puanının altına girmez. */}
      {rating !== null ? (
        <Link
          href={{ ...profile, hash: 'reviews' }}
          className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm hover:underline"
          data-testid="seller-rating"
        >
          <Stars rating={rating} label={tReviews('starsLabel', { value: rating })} />
          <span className="font-semibold">{tReviews('average', { value: rating })}</span>
          <span className="whitespace-nowrap text-muted-foreground">
            {tReviews('count', { count: seller.stats?.reviewCount ?? 0 })}
          </span>
        </Link>
      ) : null}
      {seller.stats ? (
        <SellerLevelBadge level={seller.stats.level} sales={seller.stats.totalSales} />
      ) : null}
      {seller.type === 'BUSINESS' || seller.badges.length > 0 ? (
        <ul className="flex flex-wrap gap-1">
          {seller.type === 'BUSINESS' ? (
            <li>
              <Badge tone="primary">{tUser('business')}</Badge>
            </li>
          ) : null}
          {seller.badges.map((badge) => (
            <li key={badge}>
              <Badge tone={badge === 'newMember' ? 'accent' : 'trust'}>{tBadges(badge)}</Badge>
            </li>
          ))}
        </ul>
      ) : null}
      {follow}
      {seller.store ? (
        <Link
          href={{ pathname: '/store/[slug]', params: { slug: seller.store.slug } }}
          className="text-sm font-medium text-primary hover:underline"
          data-testid="seller-store"
        >
          {t('sellerStore', { name: seller.store.name })}
        </Link>
      ) : null}
      <Link href={profile} className="text-sm font-medium text-primary hover:underline">
        {t('sellerListings')}
      </Link>
    </Card>
  );
}
