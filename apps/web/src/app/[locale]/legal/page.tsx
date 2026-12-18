import type { Locale } from '@argus/types';
import { Alert, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { serverEnv } from '../../../env';
import { getPathname, Link } from '../../../i18n/navigation';
import { alternateLanguages } from '../../../lib/listing-seo';
import { pageContext } from '../../../server/context';
import { loadLegalIndex } from '../../../server/legal';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.legal');
  const { market, locale, config } = await pageContext();
  const base = serverEnv().siteUrls[market];
  const path = (l: Locale) => getPathname({ href: '/legal', locale: l });
  return {
    title: t('title'),
    description: t('description'),
    alternates: {
      canonical: `${base}${path(locale)}`,
      languages: alternateLanguages(base, config.defaultLocale, path),
    },
  };
}

/** Yasal metin dizini (Faz 9a, ADR-0066): marketin yayımlanmış metinleri, istenen dilde. */
export default async function LegalIndexPage() {
  const t = await getTranslations('web.legal');
  const tCommon = await getTranslations('common');
  const { date } = await pageContext();
  const items = await loadLegalIndex();

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <p className="text-muted-foreground">{t('description')}</p>
      </div>
      {items === null ? (
        <Alert tone="danger">{tCommon('errors.unavailable')}</Alert>
      ) : items.length === 0 ? (
        <Card>
          <p className="text-muted-foreground">{t('empty')}</p>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="legal-index">
          {items.map((item) => (
            <li key={item.type}>
              <Card className="flex flex-col gap-1 p-4">
                <Link
                  href={{ pathname: '/legal/[slug]', params: { slug: item.slug } }}
                  className="font-semibold text-primary hover:underline"
                  data-testid={`legal-link-${item.slug}`}
                >
                  {item.title}
                </Link>
                <p className="text-sm text-muted-foreground">
                  {t('meta', { version: item.version, date: date(item.publishedAt) })}
                </p>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
