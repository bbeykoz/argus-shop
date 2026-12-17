import { getTranslations } from 'next-intl/server';
import { Link } from '../i18n/navigation';
import { ConsentSettingsLink } from './ads/consent-banner';

export async function SiteFooter() {
  const t = await getTranslations('web.footer');
  const tSafety = await getTranslations('safety.page');
  return (
    <footer className="mt-16 border-t border-border bg-card">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-sm text-muted-foreground">
        <p role="note">
          {t('safety')}{' '}
          <Link href="/safe-shopping" className="underline underline-offset-2">
            {tSafety('title')}
          </Link>
        </p>
        <p>
          <Link
            href="/account/support"
            className="underline underline-offset-2"
            data-testid="footer-support"
          >
            {t('support')}
          </Link>
        </p>
        <p>
          <Link
            href="/report-illegal-content"
            className="underline underline-offset-2"
            data-testid="footer-dsa"
          >
            {t('reportIllegal')}
          </Link>
        </p>
        <p>
          <ConsentSettingsLink />
        </p>
        <p>{t('rights', { year: new Date().getFullYear() })}</p>
      </div>
    </footer>
  );
}
