import { Alert } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { Link } from '../i18n/navigation';

/**
 * Oltalama uyarı bandı (Faz 7f, ADR-0049): ilan, sohbet, ödeme ve sipariş sayfalarında hep
 * görünür, kapatılamaz. Resmî alan adları sayfasına bağlanır.
 */
export function PhishingNotice({ className }: { readonly className?: string }) {
  const t = useTranslations('safety.notice');
  return (
    <Alert tone="warning" className={className} data-testid="phishing-notice">
      <span className="text-sm">
        {t('text')}{' '}
        <Link href="/safe-shopping" className="font-semibold underline underline-offset-2">
          {t('link')}
        </Link>
      </span>
    </Alert>
  );
}
