import { LEGAL_SLUGS } from '@argus/types';
import { getTranslations } from 'next-intl/server';
import { Link } from '../i18n/navigation';
import { ConsentSettingsLink } from './ads/consent-banner';

/** Alt bilgide doğrudan bağlanan yasal metinler; tümü dizin sayfasında. */
const LINKS = ['TERMS', 'PRIVACY_NOTICE', 'COOKIE_POLICY', 'PROHIBITED_ITEMS'] as const;

export async function SiteFooter() {
  const t = await getTranslations('web.footer');
  const tSafety = await getTranslations('safety.page');
  const tLegal = await getTranslations('legal.types');
  return (
    <footer className="mt-16 bg-[image:var(--argus-band-gradient)] text-band-foreground">
      <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-8 text-sm">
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
        <nav aria-label={t('legal')} className="flex flex-wrap gap-x-4 gap-y-1">
          <Link href="/legal" className="underline underline-offset-2" data-testid="footer-legal">
            {t('legal')}
          </Link>
          {LINKS.map((type) => (
            <Link
              key={type}
              href={{ pathname: '/legal/[slug]', params: { slug: LEGAL_SLUGS[type] } }}
              className="underline underline-offset-2"
              data-testid={`footer-legal-${LEGAL_SLUGS[type]}`}
            >
              {tLegal(type)}
            </Link>
          ))}
          <ConsentSettingsLink />
        </nav>
        <p>{t('rights', { year: new Date().getFullYear() })}</p>
      </div>
    </footer>
  );
}
