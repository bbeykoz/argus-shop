import type { Locale } from '@argus/types';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { serverEnv } from '../env';
import { getPathname } from '../i18n/navigation';
import { alternateLanguages } from '../lib/listing-seo';
import { pageContext } from './context';

/** Kurumsal sayfaların başlığı, açıklaması ve dil karşılıkları. */
export async function infoMetadata(page: 'about' | 'contact' | 'faq'): Promise<Metadata> {
  const t = await getTranslations('info');
  const { market, locale, config } = await pageContext();
  const base = serverEnv().siteUrls[market];
  const path = (l: Locale) => getPathname({ href: `/${page}`, locale: l });
  return {
    title: t(`${page}.title`),
    description: t(`${page}.description`),
    alternates: {
      canonical: `${base}${path(locale)}`,
      languages: alternateLanguages(base, config.defaultLocale, path),
    },
  };
}
