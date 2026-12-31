import { marketOverrides, type MarketOverrides } from '@argus/config';
import { Bubbles } from '@argus/ui';
import { LOCALE_TAGS, MARKETS, type Market } from '@argus/types';
import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations, setRequestLocale } from 'next-intl/server';
import { preconnect } from 'react-dom';
import { BottomNav } from '../../components/bottom-nav';
import { ConsentBanner } from '../../components/ads/consent-banner';
import { MarketSettings } from '../../components/market-settings';
import { SiteFooter } from '../../components/site-footer';
import { StandingBanner } from '../../components/standing';
import { CartWelcomeBanner } from '../../components/cart/cart-welcome-banner';
import { LegalConsentBanner } from '../../components/legal-consent';
import { SiteHeader } from '../../components/site-header';
import { ActingBanner } from '../../components/store/acting-banner';
import { LiveChatEntry } from '../../components/support/live-chat-entry';
import { serverEnv } from '../../env';
import { CLIENT_NAMESPACES } from '../../i18n/client-namespaces';
import { routing } from '../../i18n/routing';
import { parseTheme, THEME_COOKIE } from '../../lib/theme';
import { readConsent } from '../../server/ads';
import { pageContext } from '../../server/context';
import { shareImage } from '../../server/share-image';
import '../globals.css';

// Kiril alt kümesi zorunlu: Bulgarca arayüz (CLAUDE.md 6.2).
const inter = Inter({
  subsets: ['latin', 'latin-ext', 'cyrillic', 'cyrillic-ext'],
  variable: '--font-inter',
  display: 'swap',
});

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: LayoutProps<'/[locale]'>): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'common' });
  const { market } = await pageContext();
  return {
    title: { default: t('appName'), template: `%s · ${t('appName')}` },
    description: t('tagline'),
    openGraph: {
      type: 'website',
      siteName: t('appName'),
      locale: LOCALE_TAGS[locale].replace('-', '_'),
      images: [shareImage(market, locale, { kind: 'home' })],
    },
  };
}

export default async function LocaleLayout({ children, params }: LayoutProps<'/[locale]'>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  const messages = await getMessages();
  const clientMessages = Object.fromEntries(
    CLIENT_NAMESPACES.map((namespace) => [namespace, messages[namespace]]),
  );
  const t = await getTranslations('web.nav');
  const consent = await readConsent();
  // İlan fotoğrafları CDN'den: bağlantı sayfa başında kurulur (LCP, ADR-0077).
  const { mediaOrigin } = serverEnv();
  if (mediaOrigin) preconnect(mediaOrigin);

  return (
    <html lang={LOCALE_TAGS[locale]} className={inter.variable} data-theme={theme}>
      <body className="font-sans text-foreground antialiased">
        {/* Arka plan baloncukları; içerik üstündeki katmanda (ADR-0094). */}
        <Bubbles />
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2"
        >
          {t('skipToContent')}
        </a>
        <div className="relative z-10 flex min-h-screen flex-col">
          <NextIntlClientProvider messages={clientMessages}>
            <MarketSettings
              overrides={
                Object.fromEntries(MARKETS.map((m) => [m, marketOverrides(m)])) as Record<
                  Market,
                  MarketOverrides
                >
              }
            />
            {/* Sayfanın başında: uzun sayfada sonda dursaydı geç görünürdü (LCP). */}
            <ConsentBanner consent={consent} />
            <SiteHeader theme={theme} />
            <ActingBanner />
            <StandingBanner />
            <LegalConsentBanner />
            <CartWelcomeBanner />
            <main id="main" className="flex-1">
              {children}
            </main>
            <SiteFooter />
            <BottomNav />
            <LiveChatEntry />
          </NextIntlClientProvider>
        </div>
      </body>
    </html>
  );
}
