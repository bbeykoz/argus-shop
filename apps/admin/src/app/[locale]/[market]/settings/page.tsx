import { Alert, Badge, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { SettingsHistory } from '../../../../components/settings/settings-history';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import { marketSegment } from '../../../../lib/staff';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';
import { loadSettings, loadSettingsHistory } from '../../../../server/settings';
import { settingLabels } from '../../../../server/settings-labels';

/**
 * Market ayarları (ADMIN, ADR-0064): bölüm listesi ve son değişiklikler. Dosyadaki değerler
 * varsayılan; panelden kaydedilen fark veritabanında, geçmişiyle.
 */
export default async function SettingsPage({ params }: PageProps<'/[locale]/[market]/settings'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'ADMIN');
  if (!access.ok) return <NoAccess />;
  const t = await getTranslations('admin.settings');
  const format = await formatters(access.market);
  const [view, history] = await Promise.all([
    loadSettings(access.market),
    loadSettingsHistory(access.market),
  ]);
  if (!view.ok) return <Alert tone="danger">{view.error.message}</Alert>;
  if (!history.ok) return <Alert tone="danger">{history.error.message}</Alert>;
  const label = await settingLabels(view.data.sections);
  const base = `/${marketSegment(access.market)}/settings`;
  const versions = Object.fromEntries(view.data.sections.map((s) => [s.section, s.version]));

  return (
    <div className="flex flex-col gap-6" data-testid="settings-page">
      <div>
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <p className="text-muted-foreground">{t('body')}</p>
      </div>

      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t('sections')}</h2>
        <ul className="grid gap-2 sm:grid-cols-2" data-testid="settings-sections">
          {view.data.sections.map((section) => (
            <li
              key={section.section}
              className="flex flex-col gap-1 rounded-md border border-border p-3"
              data-testid={`settings-section-${section.section}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`${base}/${section.section}`}
                  className="font-medium text-primary hover:underline"
                >
                  {label(section.section)}
                </Link>
                <Badge tone={section.override === null ? 'neutral' : 'accent'}>
                  {t(section.override === null ? 'badges.file' : 'badges.panel')}
                </Badge>
                {section.invalid ? <Badge tone="primary">{t('badges.invalid')}</Badge> : null}
                {section.public ? null : <Badge tone="neutral">{t('badges.private')}</Badge>}
              </div>
              <span className="font-mono text-xs text-muted-foreground">{section.section}</span>
              {section.updatedAt ? (
                <span className="text-xs text-muted-foreground">
                  {t('updated', { date: format.dateTime(section.updatedAt) })}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t('history')}</h2>
        <SettingsHistory
          segment={segment}
          history={history.data.changes}
          versions={versions}
          label={label}
          dateTime={format.dateTime}
          showSection
        />
      </Card>
    </div>
  );
}
