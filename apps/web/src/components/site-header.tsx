import { Avatar, Button, buttonVariants, Input, LogoMark } from '@argus/ui';
import { getLocale, getTranslations } from 'next-intl/server';
import { getPathname, Link } from '../i18n/navigation';
import { isBlocked } from '../lib/standing';
import type { Theme } from '../lib/theme';
import { logoutAction } from '../server/actions/auth';
import { loadUnread } from '../server/messaging';
import { loadNotificationUnread } from '../server/notifications';
import { currentUser } from '../server/session';
import { LocaleSelect } from './locale-select';
import { NotificationBell } from './notifications/notification-bell';
import { ThemeSelect } from './theme-select';

export async function SiteHeader({ theme }: { readonly theme: Theme }) {
  const t = await getTranslations('web.nav');
  const tCommon = await getTranslations('common');
  const tStanding = await getTranslations('web.standing');
  const me = await currentUser();
  const [unread, notificationsUnread] = me
    ? await Promise.all([loadUnread(), loadNotificationUnread()])
    : [0, 0];
  const publishClosed = isBlocked(me?.status, 'publish');
  const searchAction = getPathname({ href: '/search', locale: await getLocale() });
  return (
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-2 font-bold text-primary">
          <LogoMark size={28} title={tCommon('appName')} />
          <span aria-hidden className="text-lg">
            {tCommon('appName')}
          </span>
        </Link>
        <form
          method="get"
          action={searchAction}
          role="search"
          className="ml-2 hidden max-w-md flex-1 gap-2 md:flex"
          data-testid="header-search"
        >
          <Input
            name="q"
            type="search"
            aria-label={t('search')}
            placeholder={t('searchPlaceholder')}
            maxLength={200}
            className="h-9"
          />
          <Button type="submit" size="sm" variant="outline">
            {t('search')}
          </Button>
        </form>
        <nav aria-label={t('main')} className="ml-auto flex items-center gap-2">
          {publishClosed ? (
            // Yaptırım altındaki hesap: düğme kapalı, nedeni sayfa üstündeki bantta (Faz 7h).
            <Button
              type="button"
              variant="trust"
              size="sm"
              disabled
              title={tStanding('postListingClosed')}
              data-testid="nav-post-listing"
            >
              {t('postListing')}
            </Button>
          ) : (
            <Link
              href="/post-listing"
              className={buttonVariants({ variant: 'trust', size: 'sm' })}
              data-testid="nav-post-listing"
            >
              {t('postListing')}
            </Link>
          )}
          <LocaleSelect />
          <ThemeSelect initial={theme} />
          {me ? (
            <>
              <NotificationBell initialUnread={notificationsUnread} />
              <Link
                href="/messages"
                className={buttonVariants({ variant: 'ghost', size: 'sm' })}
                data-testid="nav-messages"
              >
                <span>{t('messages')}</span>
                {unread > 0 ? (
                  <span
                    className="rounded-full bg-danger px-1.5 text-xs font-bold text-white"
                    data-testid="nav-unread"
                  >
                    <span aria-hidden>{unread}</span>
                    <span className="sr-only">{t('unread', { count: unread })}</span>
                  </span>
                ) : null}
              </Link>
              <Link
                href="/account"
                className={buttonVariants({ variant: 'ghost', size: 'sm' })}
                data-testid="nav-account"
              >
                <Avatar name={me.displayName ?? me.email} src={me.avatarUrl} size={24} decorative />
                <span className="hidden sm:inline">{t('account')}</span>
              </Link>
              <form action={logoutAction}>
                <Button type="submit" variant="outline" size="sm">
                  {t('logout')}
                </Button>
              </form>
            </>
          ) : (
            <>
              <Link href="/login" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
                {t('login')}
              </Link>
              <Link href="/register" className={buttonVariants({ size: 'sm' })}>
                {t('register')}
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
