import type { Locale } from '@argus/types';
import { Alert, Badge, Card, Markdown } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { serverEnv } from '../../../../env';
import { getPathname, Link } from '../../../../i18n/navigation';
import { legalDescription, versionParam } from '../../../../lib/legal';
import { alternateLanguages } from '../../../../lib/listing-seo';
import { pageContext } from '../../../../server/context';
import { loadLegalDocument } from '../../../../server/legal';

export async function generateMetadata({
  params,
  searchParams,
}: PageProps<'/[locale]/legal/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  const version = versionParam((await searchParams).version);
  const document = await loadLegalDocument(slug, version);
  if (!document) return {};
  const { market, locale, config } = await pageContext();
  const base = serverEnv().siteUrls[market];
  const path = (l: Locale) =>
    getPathname({ href: { pathname: '/legal/[slug]', params: { slug } }, locale: l });
  return {
    title: document.title,
    description: legalDescription(document.body),
    // Eski sürüm dizine girmez; güncel metin her dilde kendi adresinde.
    ...(version ? { robots: { index: false } } : {}),
    alternates: {
      canonical: `${base}${path(locale)}`,
      languages: alternateLanguages(base, config.defaultLocale, path),
    },
  };
}

/**
 * Yasal metin (Faz 9a, ADR-0066): güncel veya `?version=` ile eski sürüm. Metin seçilen dilde
 * yoksa marketin varsayılan dilinde, bir notla gösterilir. Sürüm geçmişi eski metinlere bağlanır.
 */
export default async function LegalDocumentPage({
  params,
  searchParams,
}: PageProps<'/[locale]/legal/[slug]'>) {
  const { slug } = await params;
  const version = versionParam((await searchParams).version);
  const document = await loadLegalDocument(slug, version);
  if (!document) notFound();
  const t = await getTranslations('web.legal');
  const tLanguage = await getTranslations('common.language');
  const { date } = await pageContext();
  const href = { pathname: '/legal/[slug]' as const, params: { slug } };

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10">
      <nav className="text-sm">
        <Link href="/legal" className="text-primary underline-offset-4 hover:underline">
          {t('all')}
        </Link>
      </nav>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold" data-testid="legal-title">
          {document.title}
        </h1>
        <p className="text-sm text-muted-foreground" data-testid="legal-meta">
          {t('meta', { version: document.version, date: date(document.publishedAt) })}
        </p>
      </div>
      {document.fallback ? (
        <Alert tone="info" data-testid="legal-fallback">
          {t('fallback', { language: tLanguage(document.locale) })}
        </Alert>
      ) : null}
      {document.current ? null : (
        <Alert tone="warning" data-testid="legal-outdated">
          <span>
            {t('outdated')}{' '}
            <Link href={href} className="font-medium underline">
              {t('current')}
            </Link>
          </span>
        </Alert>
      )}
      {document.changeSummary ? (
        <p className="text-sm">
          <span className="font-medium">{t('changeSummary')}:</span> {document.changeSummary}
        </p>
      ) : null}
      <Card className="p-6" lang={document.locale}>
        <Markdown source={document.body} data-testid="legal-body" />
      </Card>
      <section className="flex flex-col gap-2" aria-labelledby="legal-versions">
        <h2 id="legal-versions" className="text-lg font-semibold">
          {t('versions')}
        </h2>
        <ul className="flex flex-col gap-1 text-sm" data-testid="legal-versions">
          {document.versions.map((item, index) => (
            <li key={item.version} className="flex flex-wrap items-center gap-2">
              <Link
                href={index === 0 ? href : { ...href, query: { version: item.version } }}
                className="text-primary underline-offset-4 hover:underline"
                aria-current={item.version === document.version ? 'page' : undefined}
              >
                {t('versionItem', { version: item.version, date: date(item.publishedAt) })}
              </Link>
              {index === 0 ? <Badge tone="trust">{t('currentBadge')}</Badge> : null}
              {item.requiresReconsent ? <Badge>{t('reconsentBadge')}</Badge> : null}
              {item.changeSummary ? (
                <span className="text-muted-foreground">{item.changeSummary}</span>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
