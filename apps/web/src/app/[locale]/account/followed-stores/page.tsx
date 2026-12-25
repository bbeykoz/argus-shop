import { Avatar, buttonVariants } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Section } from '../../../../components/page-shell';
import { FollowButton } from '../../../../components/store/follow-button';
import { Link } from '../../../../i18n/navigation';
import { pageContext } from '../../../../server/context';
import { requireUser } from '../../../../server/require-user';
import { loadFollowedStores } from '../../../../server/stores';
import { WORLDS } from '@argus/config';

/** Takip ettiğim mağazalar (giydirme d1): mağazaya git, takibi bırak. */
export default async function FollowedStoresPage() {
  await requireUser('/account/followed-stores');
  const t = await getTranslations('web.storefront');
  const { locale, date } = await pageContext();
  const stores = await loadFollowedStores();
  const world = WORLDS.find((w) => w.storesOnly);

  return (
    <Section title={t('followed.title')} description={t('followed.description')}>
      {stores.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-6 text-center text-sm">
          <p className="text-muted-foreground" data-testid="no-followed-stores">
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
          {stores.map((store) => (
            <li key={store.slug} className="flex flex-wrap items-center gap-3 py-4">
              <Avatar name={store.name} src={store.logoUrl} size={48} />
              <div className="flex min-w-0 flex-1 flex-col">
                {store.active ? (
                  <Link
                    href={{ pathname: '/store/[slug]', params: { slug: store.slug } }}
                    className="truncate font-semibold hover:underline"
                  >
                    {store.name}
                  </Link>
                ) : (
                  <p className="truncate font-semibold text-muted-foreground">{store.name}</p>
                )}
                <p className="text-xs text-muted-foreground">
                  {store.active
                    ? t('followed.since', { date: date(store.followedAt) })
                    : t('followed.closed')}
                </p>
              </div>
              <FollowButton slug={store.slug} name={store.name} initial />
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
