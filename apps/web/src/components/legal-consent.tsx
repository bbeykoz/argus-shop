import { LEGAL_SLUGS } from '@argus/types';
import { Alert, Button } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Link } from '../i18n/navigation';
import { acceptLegalAction } from '../server/actions/legal';
import { currentUser } from '../server/session';

/**
 * Yeniden onay bandı (Faz 9a, ADR-0066): sözleşmenin yeniden onay isteyen sürümü yayımlanınca
 * oturumdaki kullanıcıda her sayfanın üstünde. Kapatılamaz; kabul edene kadar ilan yayını ve
 * Güvenli Öde siparişi API'de kapalıdır.
 */
export async function LegalConsentBanner() {
  const me = await currentUser();
  const pending = me?.pendingConsents ?? [];
  if (pending.length === 0) return null;
  const t = await getTranslations('web.legal.reconsent');
  return (
    <div className="border-b border-border bg-card">
      <div className="mx-auto max-w-6xl px-4 py-2">
        <Alert tone="warning" data-testid="legal-reconsent">
          <form
            action={acceptLegalAction.bind(null, pending)}
            className="flex flex-wrap items-center gap-3"
          >
            <span className="flex-1">
              <span className="font-semibold">{t('title')}</span> {t('body')}{' '}
              <Link
                href={{ pathname: '/legal/[slug]', params: { slug: LEGAL_SLUGS[pending[0]!] } }}
                className="font-medium underline"
              >
                {t('read')}
              </Link>
            </span>
            <Button type="submit" size="sm">
              {t('accept')}
            </Button>
          </form>
        </Alert>
      </div>
    </div>
  );
}
