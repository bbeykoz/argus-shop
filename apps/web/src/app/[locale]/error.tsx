'use client';

import { Button } from '@argus/ui';
import { useTranslations } from 'next-intl';

/**
 * Sayfa hatası. Örneğin oturum bilgisi geçici olarak alınamadığında (API 429/503) gösterilir:
 * kullanıcı giriş sayfasına gönderilmez, aynı sayfayı yeniden deneyebilir (T3-2).
 */
export default function ErrorPage({
  reset,
}: {
  readonly error: Error;
  readonly reset: () => void;
}) {
  const t = useTranslations('common');
  return (
    <div
      role="alert"
      className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-16 text-center"
    >
      <h1 className="text-xl font-semibold">{t('errorPage.title')}</h1>
      <p className="text-sm text-muted-foreground">{t('errors.unavailable')}</p>
      <Button type="button" onClick={reset} data-testid="error-retry">
        {t('errorPage.retry')}
      </Button>
    </div>
  );
}
