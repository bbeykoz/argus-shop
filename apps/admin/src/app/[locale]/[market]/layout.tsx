import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { AdminShell, NoAccess } from '../../../components/shell';
import { routing } from '../../../i18n/routing';
import { staffAccess } from '../../../server/guard';

/** Market bölümü: personel bu marketi yönetebilmeli (rol kontrolü sayfalarda). */
export default async function MarketLayout({
  children,
  params,
}: LayoutProps<'/[locale]/[market]'>) {
  const { locale, market: segment } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const access = await staffAccess(segment);
  if (!access.ok) {
    return (
      <main className="mx-auto max-w-xl px-4 py-10">
        <NoAccess />
      </main>
    );
  }
  return (
    <AdminShell staff={access.staff} market={access.market}>
      {children}
    </AdminShell>
  );
}
