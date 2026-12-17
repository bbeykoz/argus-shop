import { getTranslations } from 'next-intl/server';
import { changes, displayValue, type SettingChange } from '../../lib/settings';
import { revertSettingAction } from '../../server/actions/settings';
import { ReasonAction } from '../reason-action';

/**
 * Değişiklik geçmişi (ADR-0064): her kayıtta önce/sonra farkı, gerekçe ve geri alma. Geri alma,
 * bölümü o değişiklikten önceki farka döndürür (yeni bir değişiklik olarak kaydedilir).
 */
export async function SettingsHistory({
  segment,
  history,
  versions,
  label,
  dateTime,
  showSection,
}: {
  readonly segment: string;
  readonly history: readonly SettingChange[];
  readonly versions: Readonly<Record<string, number>>;
  readonly label: (path: string) => string;
  readonly dateTime: (value: string) => string;
  readonly showSection: boolean;
}) {
  const t = await getTranslations('admin.settings');
  const shown = (value: unknown) =>
    value === undefined || value === null ? t('unset') : displayValue(value);
  if (history.length === 0) return <p className="text-muted-foreground">{t('historyEmpty')}</p>;
  return (
    <ol className="flex flex-col gap-3 text-sm" data-testid="settings-history">
      {history.map((entry) => (
        <li
          key={entry.id}
          className="flex flex-col gap-2 rounded-md border border-border p-3"
          data-testid="settings-change"
        >
          <span className="text-xs text-muted-foreground">
            {[
              dateTime(entry.createdAt),
              ...(showSection ? [label(entry.section)] : []),
              t('versionOf', { version: entry.version }),
              ...(entry.revertOfId ? [t('revertBadge')] : []),
            ].join(' · ')}
          </span>
          <p>{t('reasonOf', { reason: entry.reason })}</p>
          <ul className="flex flex-col gap-1">
            {changes(entry.before ?? undefined, entry.after ?? undefined, entry.section).map(
              (change) => (
                <li key={change.path} className="font-mono text-xs">
                  {t('changeLine', {
                    field: label(change.path),
                    before: shown(change.before),
                    after: shown(change.after),
                  })}
                </li>
              ),
            )}
          </ul>
          <details>
            <summary className="cursor-pointer text-sm font-medium text-primary">
              {t('revert')}
            </summary>
            <div className="mt-2">
              <ReasonAction
                action={revertSettingAction.bind(
                  null,
                  segment,
                  { id: entry.id, section: entry.section },
                  versions[entry.section] ?? 0,
                )}
                label={t('revert')}
                hint={t('revertHint')}
                variant="outline"
                testId="settings-revert"
              />
            </div>
          </details>
        </li>
      ))}
    </ol>
  );
}
