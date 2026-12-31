import { Avatar } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Link } from '../../i18n/navigation';
import type { FeaturedStore } from '../../lib/stores';
import { ScrollRail } from '../scroll-rail';
import { RatingBadge } from './rating-badge';
import { LevelMedal } from './seller-level';
import { VerifiedTick } from './verified-tick';

/** Öne çıkan mağazalar (giydirme d1): en çok takip edilenler, yatay kayan kartlar. */
export async function FeaturedStores({ stores }: { readonly stores: readonly FeaturedStore[] }) {
  const t = await getTranslations('web.storefront');
  const tLevel = await getTranslations('web.sellerLevel');
  if (stores.length === 0) return null;
  return (
    <section aria-labelledby="featured-stores" className="flex flex-col gap-4">
      <div className="flex flex-col gap-0.5">
        <h2 id="featured-stores" className="text-2xl font-bold">
          {t('featured.title')}
        </h2>
        <p className="text-sm text-muted-foreground">{t('featured.subtitle')}</p>
      </div>
      <ScrollRail className="scroll-px-1 gap-3 px-1 pb-3 pt-1" testId="featured-stores">
        {stores.map((store) => (
          <li key={store.slug} className="w-52 shrink-0 snap-start">
            <Link
              href={{ pathname: '/store/[slug]', params: { slug: store.slug } }}
              className="group flex h-full flex-col items-center gap-2 rounded-xl border border-border bg-card p-4 text-center transition duration-200 hover:border-primary hover:shadow-xl hover:shadow-black/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:hover:-translate-y-1 motion-reduce:transition-none"
              data-testid="featured-store"
            >
              <Avatar name={store.name} src={store.logoUrl} size={64} />
              <span className="flex max-w-full items-center gap-1 font-semibold">
                <span className="truncate">{store.name}</span>
                {store.verified ? <VerifiedTick label={t('verified')} /> : null}
                {store.level ? (
                  <LevelMedal level={store.level} label={tLevel(`levels.${store.level}`)} />
                ) : null}
              </span>
              <span className="flex min-h-5 items-center gap-2 text-xs text-muted-foreground">
                {store.rating !== null ? (
                  <RatingBadge
                    text={t('ratingShort', { value: store.rating })}
                    label={t('rating', { value: store.rating })}
                  />
                ) : null}
                {t('followers', { count: store.followers })}
              </span>
              <span className="mt-auto rounded-full border border-border px-3 py-1 text-xs font-semibold group-hover:border-primary">
                {t('visit')}
              </span>
            </Link>
          </li>
        ))}
      </ScrollRail>
    </section>
  );
}
