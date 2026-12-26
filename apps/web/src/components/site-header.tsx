import { Avatar, Button, buttonVariants, LogoMark } from '@argus/ui';
import { getLocale, getTranslations } from 'next-intl/server';
import { getPathname, Link } from '../i18n/navigation';
import { isBlocked } from '../lib/standing';
import type { Theme } from '../lib/theme';
import { logoutAction } from '../server/actions/auth';
import { loadCartCount } from '../server/cart';
import { loadUnread } from '../server/messaging';
import { loadNotificationUnread } from '../server/notifications';
import { currentUser } from '../server/session';
import { CartLink } from './cart/cart-link';
import { LocaleSelect } from './locale-select';
import { NotificationBell } from './notifications/notification-bell';
import { SearchBox } from './search-box';
import { ThemeSelect } from './theme-select';

export async function SiteHeader({ theme }: { readonly theme: Theme }) {
  const t = await getTranslations('web.nav');
  const tCommon = await getTranslations('common');
  const tStanding = await getTranslations('web.standing');
  const me = await currentUser();
  const [unread, notificationsUnread, cart] = await Promise.all([
    me ? loadUnread() : 0,
    me ? loadNotificationUnread() : 0,
    loadCartCount(),
  ]);
  const publishClosed = isBlocked(me?.status, 'publish');
  const searchAction = getPathname({ href: '/search', locale: await getLocale() });
  return (
    <header className="border-b border-border bg-[image:var(--argus-band-gradient)] text-band-foreground shadow-lg shadow-black/20">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3">
        {/* Logo seçim ekranına döner: kayıtlı dünya yönlendirmesi atlanır (ADR-0094). */}
        <Link
          href={{ pathname: '/', query: { sec: '1' } }}
          className="flex items-center gap-2 font-extrabold tracking-tight"
          data-testid="nav-logo"
        >
          <LogoMark size={30} title={tCommon('appName')} />
          <span aria-hidden className="text-xl">
            {tCommon('appName')}
          </span>
        </Link>
        <SearchBox action={searchAction} className="ml-2 hidden max-w-xl flex-1 md:block" />
        <nav
          aria-label={t('main')}
          className="ml-auto flex flex-wrap items-center justify-end gap-2"
        >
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
              className={buttonVariants({ size: 'sm', className: 'shadow-md shadow-primary/20' })}
              data-testid="nav-post-listing"
            >
              {t('postListing')}
            </Link>
          )}
          <LocaleSelect />
          <ThemeSelect initial={theme} />
          <CartLink initial={cart.count} />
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
                    className="rounded-full bg-danger px-1.5 text-xs font-bold text-danger-foreground"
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
              <Link
                href="/login"
                className={buttonVariants({
                  variant: 'outline',
                  size: 'sm',
                  className: 'border-primary/60 bg-transparent text-primary hover:bg-primary/10',
                })}
              >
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
