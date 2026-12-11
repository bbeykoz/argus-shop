import { Alert } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Link } from '../i18n/navigation';
import { bannerKey, standingOf } from '../lib/standing';
import { pageContext } from '../server/context';
import { currentUser } from '../server/session';

/**
 * Hesap durumu bandı (Faz 7h, ADR-0051): yaptırım altındaki hesapta her sayfanın üstünde.
 * Kapatılamaz; yaptırımlar sayfasına (gerekçe ve itiraz) bağlanır.
 */
export async function StandingBanner() {
  const me = await currentUser();
  const standing = standingOf(me?.status);
  if (!me || !standing) return null;
  const t = await getTranslations('web.standing');
  const { dateTime } = await pageContext();
  const key = bannerKey(standing, me.statusUntil);
  return (
    <div className="border-b border-border bg-card">
      <div className="mx-auto max-w-6xl px-4 py-2">
        <Alert tone="warning" data-testid="standing-banner">
          <span>
            {t(`banner.${key}` as 'banner.restricted', {
              date: me.statusUntil ? dateTime(me.statusUntil) : '',
            })}{' '}
            <Link href="/account/penalties" className="font-medium underline">
              {t('details')}
            </Link>
          </span>
        </Alert>
      </div>
    </div>
  );
}

/** Kapalı işlemin yerinde kısa açıklama (düğme gösterilmez ya da kapalı gösterilir). */
export async function StandingNote({ testId }: { readonly testId?: string }) {
  const me = await currentUser();
  const standing = standingOf(me?.status);
  if (!standing) return null;
  const t = await getTranslations('web.standing');
  return (
    <p className="text-sm text-muted-foreground" data-testid={testId ?? 'standing-note'}>
      {t(`note.${standing}`)}{' '}
      <Link href="/account/penalties" className="text-primary underline-offset-4 hover:underline">
        {t('details')}
      </Link>
    </p>
  );
}
