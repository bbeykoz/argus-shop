import { getTranslations } from 'next-intl/server';
import { PreferenceMatrixForm } from '../../../../components/notifications/preference-matrix';
import { Section } from '../../../../components/page-shell';
import { loadPreferences } from '../../../../server/notifications';
import { requireUser } from '../../../../server/require-user';

/** Bildirim ayarları (Faz 4e): kategori × kanal. Varsayılanlar market ayarından gelir. */
export default async function NotificationSettingsPage() {
  await requireUser('/account/notifications');
  const t = await getTranslations('notifications.settings');
  const matrix = await loadPreferences();
  return (
    <Section title={t('title')} description={t('intro')}>
      {matrix ? <PreferenceMatrixForm matrix={matrix} /> : null}
    </Section>
  );
}
