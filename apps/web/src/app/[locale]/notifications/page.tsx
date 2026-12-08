import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { NotificationList } from '../../../components/notifications/notification-list';
import { pageContext } from '../../../server/context';
import { loadNotifications } from '../../../server/notifications';
import { requireUser } from '../../../server/require-user';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('notifications.page');
  return { title: t('title'), robots: { index: false } };
}

/** Bildirim merkezi (Faz 4e): teklifler, fiyat düşüşleri, kayıtlı aramalar, güvenlik. */
export default async function NotificationsPage() {
  await requireUser('/notifications');
  const t = await getTranslations('notifications.page');
  const { locale, config } = await pageContext();
  const page = await loadNotifications();
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-8">
      <h1 className="text-2xl font-bold">{t('title')}</h1>
      <NotificationList
        initial={page.items}
        nextBefore={page.nextBefore}
        unread={page.unread}
        locale={locale}
        timeZone={config.timeZone}
      />
    </div>
  );
}
