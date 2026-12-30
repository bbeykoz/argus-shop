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
import { MobileMenu } from './mobile-menu';
import { NotificationBell } from './notifications/notification-bell';
import { SearchBox } from './search-box';
import { pageContext } from '../server/context';
import { ThemeSelect } from './theme-select';

/** Telefonda menüde duran öğeler. */
const WIDE_ONLY = 'max-md:hidden';

/**
 * Başlık. Telefonda iki satır: logo, sepet, bildirim ve menü ("İlan ver" alt menüdedir); altında tam genişlikte
 * arama (giydirme son). Geniş ekranda her şey tek satırda.
 */
export async function SiteHeader({ theme }: { readonly theme: Theme }) {
  const t = await getTranslations('web.nav');
  const tCommon = await getTranslations('common');
  const tStanding = await getTranslations('web.standing');
  const { config } = await pageContext();
  const me = await currentUser();
  const [unread, notificationsUnread, cart] = await Promise.all([
    // Okunamayan sayı rozette gösterilmez.
    me ? loadUnread().then((count) => count ?? 0) : 0,
    me ? loadNotificationUnread() : 0,
    loadCartCount(),
  ]);
  const publishClosed = isBlocked(me?.status, 'publish');
  const searchAction = getPathname({ href: '/search', locale: await getLocale() });
  const postListing = (
    <>
      <span className="max-md:hidden">{t('postListing')}</span>
      <span className="md:hidden">{t('postListingShort')}</span>
    </>
  );
  return (
    <header className="border-b border-border bg-[image:var(--argus-band-gradient)] text-band-foreground shadow-lg shadow-black/20">
      <div
        className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-2 gap-y-2.5 px-4 py-2.5 md:gap-3 md:py-3"
        data-testid="site-header"
      >
        {/* Logo seçim ekranına döner: kayıtlı dünya yönlendirmesi atlanır (ADR-0094). */}
        <Link
          href={{ pathname: '/', query: { sec: '1' } }}
          className="flex items-center gap-2 font-extrabold tracking-tight"
          data-testid="nav-logo"
        >
          <LogoMark size={30} title={tCommon('appName')} />
          {/* 360 pikselin altında yalnızca amblem: birinci satır taşmasın. */}
          <span aria-hidden className="text-xl max-[359px]:hidden">
            {tCommon('appName')}
          </span>
        </Link>
        <SearchBox
          action={searchAction}
          photoSearch={config.listing.photoSearch.enabled}
          className="order-last w-full md:order-none md:ml-2 md:w-auto md:max-w-xl md:flex-1"
        />
        <nav
          aria-label={t('main')}
          className="ml-auto flex items-center justify-end gap-1 md:flex-wrap md:gap-2"
        >
          {publishClosed ? (
            // Yaptırım altındaki hesap: düğme kapalı, nedeni sayfa üstündeki bantta (Faz 7h).
            <Button
              type="button"
              variant="trust"
              size="sm"
              className="nav-post"
              disabled
              title={tStanding('postListingClosed')}
              data-testid="nav-post-listing"
            >
              {postListing}
            </Button>
          ) : (
            <Link
              href="/post-listing"
              className={buttonVariants({
                size: 'sm',
                className: 'nav-post shadow-md shadow-primary/20',
              })}
              data-testid="nav-post-listing"
            >
              {postListing}
            </Link>
          )}
          <div className="contents max-md:hidden">
            <LocaleSelect />
            <ThemeSelect initial={theme} />
          </div>
          <CartLink initial={cart.count} />
          {me ? (
            <>
              <NotificationBell initialUnread={notificationsUnread} />
              <Link
                href="/messages"
                className={buttonVariants({ variant: 'ghost', size: 'sm', className: WIDE_ONLY })}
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
                className={buttonVariants({ variant: 'ghost', size: 'sm', className: WIDE_ONLY })}
                data-testid="nav-account"
              >
                <Avatar name={me.displayName ?? me.email} src={me.avatarUrl} size={24} decorative />
                <span>{t('account')}</span>
              </Link>
              <form action={logoutAction} className={WIDE_ONLY}>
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
                  className:
                    'border-primary/60 bg-transparent text-primary hover:bg-primary/10 max-md:hidden',
                })}
              >
                {t('login')}
              </Link>
              <Link
                href="/register"
                className={buttonVariants({ size: 'sm', className: WIDE_ONLY })}
              >
                {t('register')}
              </Link>
            </>
          )}
          <MobileMenu
            user={me ? { name: me.displayName ?? me.email, avatarUrl: me.avatarUrl } : null}
            unread={unread}
            theme={theme}
          />
        </nav>
      </div>
    </header>
  );
}
