import { Alert, Button } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AccountNav } from '../../../components/account-nav';
import { cancelDeletionAction } from '../../../server/actions/account';
import { pageContext } from '../../../server/context';
import { currentUser } from '../../../server/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.account');
  return { title: t('title'), robots: { index: false } };
}

export default async function AccountLayout({ children }: LayoutProps<'/[locale]/account'>) {
  // Oturum yoksa yönlendirmeyi sayfa yapar (girişten sonra o sayfaya dönülsün diye).
  const me = await currentUser();
  if (!me) return children;
  const t = await getTranslations('web.account');
  const { date } = await pageContext();
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8">
      <h1 className="text-2xl font-bold">{t('title')}</h1>
      {me.deletionScheduledFor ? (
        <Alert tone="warning" className="flex flex-wrap items-center justify-between gap-3">
          <span>{t('deletionBanner', { date: date(me.deletionScheduledFor) })}</span>
          <form action={cancelDeletionAction}>
            <Button type="submit" size="sm" data-testid="cancel-deletion">
              {t('cancelDeletion')}
            </Button>
          </form>
        </Alert>
      ) : null}
      <div className="grid gap-6 md:grid-cols-[15rem_minmax(0,1fr)]">
        <AccountNav />
        <div className="flex min-w-0 flex-col gap-6">{children}</div>
      </div>
    </div>
  );
}
