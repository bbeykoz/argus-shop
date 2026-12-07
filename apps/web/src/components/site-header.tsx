import { Avatar, Button, buttonVariants, LogoMark } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Link } from '../i18n/navigation';
import type { Theme } from '../lib/theme';
import { logoutAction } from '../server/actions/auth';
import { currentUser } from '../server/session';
import { LocaleSelect } from './locale-select';
import { ThemeSelect } from './theme-select';

export async function SiteHeader({ theme }: { readonly theme: Theme }) {
  const t = await getTranslations('web.nav');
  const tCommon = await getTranslations('common');
  const me = await currentUser();
  return (
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-2 font-bold text-primary">
          <LogoMark size={28} title={tCommon('appName')} />
          <span aria-hidden className="text-lg">
            {tCommon('appName')}
          </span>
        </Link>
        <nav aria-label={t('main')} className="ml-auto flex items-center gap-2">
          <Link
            href="/post-listing"
            className={buttonVariants({ variant: 'trust', size: 'sm' })}
            data-testid="nav-post-listing"
          >
            {t('postListing')}
          </Link>
          <LocaleSelect />
          <ThemeSelect initial={theme} />
          {me ? (
            <>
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
