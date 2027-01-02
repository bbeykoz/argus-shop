import type { Locale } from '@argus/types';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { serverEnv } from '../env';
import { getPathname } from '../i18n/navigation';
import type { FaqTopicItems } from '../lib/faq';
import { alternateLanguages } from '../lib/listing-seo';
import { api } from './api';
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

/** Sık sorulan sorular, sayfanın dilinde (`GET /v1/faq`, oturumsuz); okunamazsa null. */
export async function loadFaq(): Promise<readonly FaqTopicItems[] | null> {
  const result = await api<{ groups: FaqTopicItems[] }>('/v1/faq', { auth: false });
  return result.ok ? result.data.groups : null;
}
