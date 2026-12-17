import { getMarketConfig } from '@argus/config';
import { Alert, Badge, Card } from '@argus/ui';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ReasonAction } from '../../../../../components/settings/reason-action';
import { SettingsForm } from '../../../../../components/settings/settings-form';
import { SettingsHistory } from '../../../../../components/settings/settings-history';
import { NoAccess } from '../../../../../components/shell';
import { Link } from '../../../../../i18n/navigation';
import { marketSegment } from '../../../../../lib/staff';
import { resetSettingsAction } from '../../../../../server/actions/settings';
import { formatters } from '../../../../../server/format';
import { staffAccess } from '../../../../../server/guard';
import { loadSettings, loadSettingsHistory } from '../../../../../server/settings';
import { settingLabels } from '../../../../../server/settings-labels';

/** Bir ayar bölümü (ADMIN, ADR-0064): şemadan form, sıfırlama ve bölüm geçmişi. */
export default async function SettingsSectionPage({
  params,
}: PageProps<'/[locale]/[market]/settings/[section]'>) {
  const { market: segment, section: name } = await params;
  const access = await staffAccess(segment, 'ADMIN');
  if (!access.ok) return <NoAccess />;
  const t = await getTranslations('admin.settings');
  const format = await formatters(access.market);
  const view = await loadSettings(access.market);
  if (!view.ok) return <Alert tone="danger">{view.error.message}</Alert>;
  const section = view.data.sections.find((s) => s.section === name);
  if (!section) notFound();
  const history = await loadSettingsHistory(access.market, section.section);
  if (!history.ok) return <Alert tone="danger">{history.error.message}</Alert>;
  const label = await settingLabels(view.data.sections);

  return (
    <div className="flex flex-col gap-6" data-testid="settings-section">
      <div className="flex flex-col gap-1">
        <Link
          href={`/${marketSegment(access.market)}/settings`}
          className="text-sm text-primary hover:underline"
        >
          {t('back')}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold">{label(section.section)}</h1>
          <Badge tone={section.override === null ? 'neutral' : 'accent'}>
            {t(section.override === null ? 'badges.file' : 'badges.panel')}
          </Badge>
          {section.public ? null : <Badge tone="neutral">{t('badges.private')}</Badge>}
        </div>
        <p className="text-sm text-muted-foreground">
          {[
            section.section,
            t('versionOf', { version: section.version }),
            ...(section.updatedAt
              ? [t('updated', { date: format.dateTime(section.updatedAt) })]
              : []),
          ].join(' · ')}
        </p>
      </div>

      {section.invalid ? <Alert tone="danger">{t('invalidBody')}</Alert> : null}

      <Card className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">{t('formBody')}</p>
        <SettingsForm
          segment={segment}
          section={section.section}
          schema={section.schema}
          current={section.effective}
          defaults={section.defaults}
          version={section.version}
          locked={view.data.locked}
          currency={getMarketConfig(access.market).currency}
        />
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t('reset')}</h2>
        <ReasonAction
          action={resetSettingsAction.bind(null, segment, section.section, section.version)}
          label={t('reset')}
          hint={t(section.override === null ? 'resetNothing' : 'resetHint')}
          variant="outline"
          disabled={section.override === null}
          testId="settings-reset"
        />
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t('history')}</h2>
        <SettingsHistory
          segment={segment}
          history={history.data.changes}
          versions={{ [section.section]: section.version }}
          label={label}
          dateTime={format.dateTime}
          showSection={false}
        />
      </Card>
    </div>
  );
}
