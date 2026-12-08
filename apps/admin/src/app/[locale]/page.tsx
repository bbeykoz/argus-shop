import type { Locale } from '@argus/types';
import { Card } from '@argus/ui';
import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { NoAccess } from '../../components/shell';
import { redirect } from '../../i18n/navigation';
import { routing } from '../../i18n/routing';
import { isStaff, marketSegment } from '../../lib/staff';
import { requireSignedIn } from '../../server/guard';

/** Giriş noktası: personelin ilk marketine gider. */
export default async function AdminIndex({ params }: PageProps<'/[locale]'>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const staff = await requireSignedIn();
  const market = staff.staffMarkets[0];
  if (isStaff(staff) && market) {
    redirect({ href: `/${marketSegment(market)}`, locale: locale as Locale });
  }
  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <Card>
        <NoAccess />
      </Card>
    </main>
  );
}
