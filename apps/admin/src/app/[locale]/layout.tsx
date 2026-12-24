import { LOCALE_TAGS } from '@argus/types';
import { Bubbles } from '@argus/ui';
import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { notFound } from 'next/navigation';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { routing } from '../../i18n/routing';
import '../globals.css';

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
  const t = await getTranslations({ locale, namespace: 'admin' });
  // Yönetim paneli arama motorlarında indekslenmemeli.
  return { title: t('title'), robots: { index: false, follow: false } };
}

export default async function AdminLayout({ children, params }: LayoutProps<'/[locale]'>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  return (
    <html lang={LOCALE_TAGS[locale]} className={inter.variable}>
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        {/* Arka plan baloncukları; panel içeriği üstteki katmanda (ADR-0094). */}
        <Bubbles />
        <div className="relative z-10 min-h-screen">
          <NextIntlClientProvider>{children}</NextIntlClientProvider>
        </div>
      </body>
    </html>
  );
}
