import { WORLDS } from '@argus/config';
import { formatNumber } from '@argus/i18n';
import { buttonVariants, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { CSSProperties } from 'react';
import { MoneyPath } from '../../../components/info/money-path';
import { Glyph, WORLD_GLYPHS } from '../../../components/world/glyph';
import { Link } from '../../../i18n/navigation';
import type { SearchResult } from '../../../lib/listing-api';
import { pageContext } from '../../../server/context';
import { infoMetadata } from '../../../server/info';
import { cachedPublic, PUBLIC_TTL } from '../../../server/public-cache';

/** Sayılar canlıdır: arama dizinindeki yayındaki ilanlar. Okunamayan ya da sıfır olan yazılmaz. */
const STATS = [
  { id: 'listings', query: 'size=1' },
  { id: 'safePay', query: 'safePay=true&size=1' },
  { id: 'stores', query: 'store=true&size=1' },
] as const;
const VALUES = [
  { id: 'price', icon: 'tag' },
  { id: 'fair', icon: 'user' },
  { id: 'privacy', icon: 'key' },
] as const;

export function generateMetadata(): Promise<Metadata> {
  return infoMetadata('about');
}

/** Hakkımızda (göze çarpanlar 4, ADR-0127). */
export default async function AboutPage() {
  const [t, tWorlds, { locale }, ...results] = await Promise.all([
    getTranslations('info.about'),
    getTranslations('web.worlds'),
    pageContext(),
    ...STATS.map(({ query }) =>
      cachedPublic<SearchResult>(`/v1/search?${query}`, PUBLIC_TTL.discovery),
    ),
  ]);
  const stats = STATS.flatMap(({ id }, i) => {
    const result = results[i];
    const total = result?.ok ? result.data.total.value : 0;
    return total > 0 ? [{ id, total: formatNumber(total, locale) }] : [];
  });
  const step = (id: 'pay' | 'hold' | 'release') => ({
    title: t(`how.${id}.title`),
    text: t(`how.${id}.text`),
  });

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-14 px-4 py-8 sm:py-10">
      <section className="flex flex-col gap-8 rounded-3xl bg-[image:var(--argus-band-gradient)] px-6 py-10 text-band-foreground shadow-lg sm:px-12 sm:py-14">
        <div className="flex max-w-3xl flex-col gap-4">
          <h1 className="text-sm font-semibold" data-testid="info-title">
            {t('title')}
          </h1>
          <p className="text-balance text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
            {t('lead')}
          </p>
          <p className="text-lg leading-relaxed">{t('body')}</p>
        </div>
        {stats.length > 0 ? (
          <dl
            className="grid gap-6 border-t border-current/20 pt-6 sm:grid-cols-3"
            data-testid="about-stats"
          >
            {stats.map((stat) => (
              <div key={stat.id} className="flex flex-col-reverse">
                <dt>{t(`stats.${stat.id}`)}</dt>
                <dd className="text-4xl font-extrabold tabular-nums">{stat.total}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </section>

      <section aria-labelledby="how" className="flex flex-col gap-8">
        <h2 id="how" className="text-2xl font-bold md:text-center">
          {t('howTitle')}
        </h2>
        <MoneyPath steps={{ pay: step('pay'), hold: step('hold'), release: step('release') }} />
      </section>

      <section aria-labelledby="worlds" className="flex flex-col gap-5">
        <h2 id="worlds" className="text-2xl font-bold">
          {t('worldsTitle')}
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {WORLDS.map((world) => (
            <li key={world.id}>
              <Link
                href={{
                  pathname: '/explore/[world]',
                  params: { world: world.slugs[locale] },
                }}
                style={{ '--world-tint': world.tint } as CSSProperties}
                className="about-world flex h-full flex-col gap-3 rounded-2xl border border-border bg-card p-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <span aria-hidden className="about-world-icon">
                  <Glyph name={WORLD_GLYPHS[world.id]} className="size-6" />
                </span>
                <span className="font-bold">{tWorlds(`${world.id}.name`)}</span>
                <span className="text-sm text-muted-foreground">
                  {tWorlds(`${world.id}.tagline`)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="values" className="flex flex-col gap-5">
        <h2 id="values" className="text-2xl font-bold">
          {t('valuesTitle')}
        </h2>
        <ul className="grid gap-4 md:grid-cols-3">
          {VALUES.map(({ id, icon }) => (
            <li key={id}>
              <Card className="flex h-full flex-col gap-2">
                <Glyph name={icon} className="size-6 text-trust" />
                <h3 className="font-bold">{t(`values.${id}.title`)}</h3>
                <p className="text-sm text-muted-foreground">{t(`values.${id}.text`)}</p>
              </Card>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-3 pt-2">
          <Link href="/post-listing" className={buttonVariants()}>
            {t('cta')}
          </Link>
          <Link href="/faq" className={buttonVariants({ variant: 'outline' })}>
            {t('ctaFaq')}
          </Link>
        </div>
      </section>
    </div>
  );
}
