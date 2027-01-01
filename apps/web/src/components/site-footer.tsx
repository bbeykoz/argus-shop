import { categoryLook, WORLDS, type MarketConfig } from '@argus/config';
import { LEGAL_SLUGS, type Locale } from '@argus/types';
import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Link } from '../i18n/navigation';
import { pageContext } from '../server/context';
import { loadCategoryTree } from '../server/listings';
import { ConsentSettingsLink } from './ads/consent-banner';
import { SocialLinks } from './info/social-links';
import { CategoryIcon } from './world/category-icon';
import { Glyph } from './world/glyph';

/** Alt bilgide doğrudan bağlanan yasal metinler; tümü dizin sayfasında. */
const LINKS = ['TERMS', 'PRIVACY_NOTICE', 'COOKIE_POLICY', 'PROHIBITED_ITEMS'] as const;
/** Kurumsal sayfalar (göze çarpanlar 4). */
const CORPORATE = ['about', 'contact', 'faq'] as const;
/** Kart şemalarının adı özel addır; marka görseli kullanılmaz. */
const CARD_NAMES: Record<MarketConfig['payments']['cards'][number], string> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  troy: 'Troy',
  amex: 'American Express',
};
const TRUST = [
  { id: 'escrow', icon: 'shield' },
  { id: 'instant', icon: 'bolt' },
  { id: 'dispute', icon: 'user' },
] as const;
const LINK_BASE =
  'py-1 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const LINK = `inline-block ${LINK_BASE}`;

function Column({
  id,
  title,
  className,
  children,
}: {
  readonly id: string;
  readonly title: string;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <nav aria-labelledby={`footer-${id}`} className={className}>
      <h2 id={`footer-${id}`} className="mb-2 text-base font-bold">
        {title}
      </h2>
      {children}
    </nav>
  );
}

/**
 * Alt bilgi (görsel 2, ADR-0112): güven satırı; kategoriler, dünyalar, destek ve yasal metinler ayrı
 * sütunlarda. Telefonda iki sütun.
 */
export async function SiteFooter() {
  const [t, tSafety, tLegal, tWorlds, tDeals, tOutfits, tIndex, tWanted, locale, tree, { config }] =
    await Promise.all([
      getTranslations('web.footer'),
      getTranslations('safety.page'),
      getTranslations('legal.types'),
      getTranslations('web.worlds'),
      getTranslations('web.deals'),
      getTranslations('web.outfits'),
      getTranslations('web.propertyIndex'),
      getTranslations('web.buyRequests'),
      getLocale() as Promise<Locale>,
      loadCategoryTree(),
      pageContext(),
    ]);
  return (
    <footer className="mt-16 bg-[image:var(--argus-band-gradient)] text-sm text-band-foreground">
      <div className="border-b border-current/10">
        <ul className="mx-auto grid max-w-7xl gap-5 px-4 py-6 sm:grid-cols-3">
          {TRUST.map(({ id, icon }) => (
            <li key={id} className="flex items-start gap-3">
              <span
                aria-hidden
                className="grid size-10 shrink-0 place-items-center rounded-xl bg-current/10"
              >
                <Glyph name={icon} className="size-5" strokeWidth={2} />
              </span>
              <span className="flex flex-col">
                <span className="font-bold">{t(`trust.${id}.title`)}</span>
                <span>{t(`trust.${id}.text`)}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-x-6 gap-y-8 px-4 py-8 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr]">
        {tree.length > 0 ? (
          <Column id="categories" title={t('categories')} className="col-span-2 lg:col-span-1">
            <ul className="grid grid-cols-2 gap-x-6 gap-y-1.5" data-testid="footer-categories">
              {tree.map((category) => (
                <li key={category.id}>
                  <Link
                    href={{ pathname: '/[...path]', params: { path: [category.slug] } }}
                    prefetch={false}
                    className={`${LINK_BASE} flex items-center gap-2.5`}
                  >
                    <CategoryIcon
                      {...categoryLook(category.key, category.icon)}
                      className="size-7 rounded-lg"
                    />
                    {category.name}
                  </Link>
                </li>
              ))}
            </ul>
          </Column>
        ) : null}
        <Column id="explore" title={t('explore')}>
          <ul>
            {config.listing.weeklyDeals.enabled ? (
              <li>
                <Link href="/deals" prefetch={false} className={LINK}>
                  {tDeals('title')}
                </Link>
              </li>
            ) : null}
            <li>
              <Link href="/outfit" prefetch={false} className={LINK}>
                {tOutfits('title')}
              </Link>
            </li>
            {config.priceInsight.propertyIndex.enabled ? (
              <li>
                <Link href="/property-index" prefetch={false} className={LINK}>
                  {tIndex('title')}
                </Link>
              </li>
            ) : null}
            {config.buyRequests.enabled ? (
              <li>
                <Link href="/wanted" prefetch={false} className={LINK}>
                  {tWanted('title')}
                </Link>
              </li>
            ) : null}
            {WORLDS.map((world) => (
              <li key={world.id}>
                <Link
                  href={{ pathname: '/explore/[world]', params: { world: world.slugs[locale] } }}
                  prefetch={false}
                  className={LINK}
                >
                  {tWorlds(`${world.id}.name`)}
                </Link>
              </li>
            ))}
          </ul>
        </Column>
        <Column id="help" title={t('help')}>
          <ul>
            <li>
              <Link href="/safe-shopping" prefetch={false} className={LINK}>
                {tSafety('title')}
              </Link>
            </li>
            <li>
              <Link
                href="/account/support"
                prefetch={false}
                className={LINK}
                data-testid="footer-support"
              >
                {t('support')}
              </Link>
            </li>
            <li>
              <Link
                href="/report-illegal-content"
                prefetch={false}
                className={LINK}
                data-testid="footer-dsa"
              >
                {t('reportIllegal')}
              </Link>
            </li>
          </ul>
        </Column>
        <Column id="corporate" title={t('corporate')}>
          <ul>
            {CORPORATE.map((page) => (
              <li key={page}>
                <Link
                  href={`/${page}`}
                  prefetch={false}
                  className={LINK}
                  data-testid={`footer-${page}`}
                >
                  {t(page)}
                </Link>
              </li>
            ))}
          </ul>
        </Column>
        <Column id="legal" title={t('legal')}>
          <ul>
            {LINKS.map((type) => (
              <li key={type}>
                <Link
                  href={{ pathname: '/legal/[slug]', params: { slug: LEGAL_SLUGS[type] } }}
                  prefetch={false}
                  className={LINK}
                  data-testid={`footer-legal-${LEGAL_SLUGS[type]}`}
                >
                  {tLegal(type)}
                </Link>
              </li>
            ))}
            <li>
              <Link href="/legal" prefetch={false} className={LINK} data-testid="footer-legal">
                {t('allLegal')}
              </Link>
            </li>
            <li>
              <ConsentSettingsLink className={LINK} />
            </li>
          </ul>
        </Column>
      </div>
      <div className="border-t border-current/10">
        <div className="footer-end mx-auto flex max-w-7xl flex-col gap-2 px-4 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 pb-3 empty:hidden">
            {config.payments.cards.length > 0 ? (
              <ul
                aria-label={t('cards')}
                className="flex flex-wrap gap-2"
                data-testid="footer-cards"
              >
                {config.payments.cards.map((card) => (
                  <li
                    key={card}
                    className="rounded-md border border-current/25 px-2.5 py-1 text-xs font-bold tracking-wide"
                  >
                    {CARD_NAMES[card]}
                  </li>
                ))}
              </ul>
            ) : null}
            <SocialLinks company={config.company} label={t('social')} />
          </div>
          <p role="note">{t('safety')}</p>
          <p className="flex flex-wrap justify-between gap-x-6 gap-y-1">
            <span>{t('rights', { year: new Date().getFullYear() })}</span>
            <span>{t('app')}</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
