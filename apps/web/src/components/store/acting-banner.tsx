import { Alert, Button } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { stopActingAction } from '../../server/actions/stores';
import { actingStore } from '../../server/stores';

/**
 * Mağaza adına çalışma bandı (Faz 8f, ADR-0058): çalışan bir mağaza seçtiyse her sayfanın
 * üstünde görünür. İlanlar ve mesajlar mağazanındır; geri kalan her şey kendi hesabıdır.
 */
export async function ActingBanner() {
  const acting = await actingStore();
  if (!acting) return null;
  const t = await getTranslations('web.store.acting');
  const active = acting.membership?.active === true;
  return (
    <div className="border-b border-border bg-card">
      <div className="mx-auto max-w-6xl px-4 py-2">
        <Alert
          tone={active ? 'info' : 'warning'}
          className="flex flex-wrap items-center justify-between gap-3"
          data-testid="acting-banner"
        >
          <span>
            {active
              ? t('active', { store: acting.membership?.store?.name ?? t('unnamed') })
              : t('inactive')}
          </span>
          <form action={stopActingAction}>
            <Button type="submit" size="sm" variant="outline" data-testid="acting-stop">
              {t('stop')}
            </Button>
          </form>
        </Alert>
      </div>
    </div>
  );
}
