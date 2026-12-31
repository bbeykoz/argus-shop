import { WORLDS } from '@argus/config';
import { Avatar, buttonVariants } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { CardGrid, ListingCard } from '../../../../components/listing/listing-card';
import { Section } from '../../../../components/page-shell';
import { FollowButton } from '../../../../components/store/follow-button';
import { Link } from '../../../../i18n/navigation';
import type { FollowTarget } from '../../../../lib/stores';
import { pageContext } from '../../../../server/context';
import { requireUser } from '../../../../server/require-user';
import {
  loadFollowedListings,
  loadFollowedSellers,
  loadFollowedStores,
} from '../../../../server/stores';

/**
 * Takip ettiklerim (giydirme d1, ADR-0133): mağaza ve satıcılar en yeni takip önce, altında hepsinin
 * yeni ilanları.
 */
export default async function FollowedPage() {
  await requireUser('/account/followed-stores');
  const [t, { locale, date }, stores, sellers, listings] = await Promise.all([
    getTranslations('web.storefront'),
    pageContext(),
    loadFollowedStores(),
    loadFollowedSellers(),
    loadFollowedListings(),
  ]);
  const world = WORLDS.find((w) => w.storesOnly);
  const since = (value: string) => t('followed.since', { date: date(value) });
  const rows = [
    ...stores.map((store) => ({
      key: store.slug,
      target: { kind: 'store', slug: store.slug } as FollowTarget,
      name: store.name,
      image: store.logoUrl,
      followedAt: store.followedAt,
      note: store.active ? since(store.followedAt) : t('followed.closed'),
      link: store.active
        ? (name: ReactNode) => (
            <Link
              href={{ pathname: '/store/[slug]', params: { slug: store.slug } }}
              className="line-clamp-2 font-semibold hover:underline"
            >
              {name}
            </Link>
          )
        : null,
    })),
    ...sellers.map((seller) => ({
      key: seller.id,
      target: { kind: 'seller', id: seller.id } as FollowTarget,
      name: seller.name,
      image: seller.avatarUrl,
      followedAt: seller.followedAt,
      note: seller.active
        ? `${t('followed.listings', { count: seller.listingCount })} · ${since(seller.followedAt)}`
        : t('followed.inactive'),
      link: seller.active
        ? (name: ReactNode) => (
            <Link
              href={{ pathname: '/user/[id]', params: { id: seller.id } }}
              className="line-clamp-2 font-semibold hover:underline"
            >
              {name}
            </Link>
          )
        : null,
    })),
  ].sort((a, b) => b.followedAt.localeCompare(a.followedAt));

  return (
    <div className="flex flex-col gap-6">
      <Section title={t('followed.title')} description={t('followed.description')}>
        {rows.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center text-sm">
            <p className="max-w-md text-muted-foreground" data-testid="no-followed-stores">
              {t('followed.empty')}
            </p>
            {world ? (
              <Link
                href={{ pathname: '/explore/[world]', params: { world: world.slugs[locale] } }}
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                {t('followed.explore')}
              </Link>
            ) : null}
          </div>
        ) : (
          <ul className="flex flex-col divide-y divide-border" data-testid="followed-stores">
            {rows.map((row) => (
              <li key={row.key} className="flex flex-wrap items-center gap-3 py-4">
                <Avatar name={row.name} src={row.image} size={48} />
                <div className="flex min-w-0 flex-1 flex-col">
                  {row.link ? (
                    row.link(row.name)
                  ) : (
                    <p className="line-clamp-2 font-semibold text-muted-foreground">{row.name}</p>
                  )}
                  <p className="text-xs text-muted-foreground">{row.note}</p>
                </div>
                <FollowButton target={row.target} name={row.name} initial />
              </li>
            ))}
          </ul>
        )}
      </Section>
      {rows.length > 0 ? (
        <Section title={t('followed.feed')}>
          {listings.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('followed.feedEmpty')}</p>
          ) : (
            <CardGrid testId="followed-listings">
              {listings.map((card) => (
                <li key={card.id}>
                  <ListingCard card={card} locale={locale} />
                </li>
              ))}
            </CardGrid>
          )}
        </Section>
      ) : null}
    </div>
  );
}
