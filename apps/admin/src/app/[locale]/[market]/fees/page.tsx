import { Alert, Badge, Card } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { ActionButton } from '../../../../components/action-button';
import { FeeForm } from '../../../../components/fees/fee-form';
import { NoAccess } from '../../../../components/shell';
import {
  categoryRows,
  FEE_FIELDS,
  overrideKey,
  type FeeField,
  type FeeHistoryEntry,
  type FeeRule,
} from '../../../../lib/fees';
import { removeFeeAction } from '../../../../server/actions/fees';
import { loadFees } from '../../../../server/fees';
import { formatters } from '../../../../server/format';
import { staffAccess } from '../../../../server/guard';

/**
 * Komisyon ve hizmet bedeli (ADMIN, ADR-0042): yapılandırma varsayılan, panel istisnası onu
 * ezer; yalnızca yeni siparişlere uygulanır. Her değişiklik denetim kaydında (önce / sonra).
 */
export default async function FeesPage({ params }: PageProps<'/[locale]/[market]/fees'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'ADMIN');
  if (!access.ok) return <NoAccess />;
  const t = await getTranslations('admin.fees');
  const format = await formatters(access.market);
  const result = await loadFees(access.market);
  if (!result.ok) return <Alert tone="danger">{result.error.message}</Alert>;
  const view = result.data;
  const general = view.overrides.find((o) => o.categoryKey === null) ?? null;

  const amount = (minor: number) =>
    format.money({ amountMinor: minor, currency: view.currency }) ?? '';
  const value = (field: FeeField, v: number | null) => {
    if (v === null) return t('unlimited');
    return field.endsWith('Bps') ? t('percent', { rate: v / 10_000 }) : amount(v);
  };
  /** Verilen alanlar "ad: değer" biçiminde (kısmi kural). */
  const ruleText = (rule: Partial<FeeRule> | null) =>
    rule && Object.keys(rule).length > 0
      ? FEE_FIELDS.filter((f) => rule[f] !== undefined)
          .map((f) => `${t(`fields.${f}`)}: ${value(f, rule[f] ?? null)}`)
          .join(' · ')
      : t('none');
  const target = (entry: { categoryKey: string | null; mediated: boolean }) =>
    entry.categoryKey === null
      ? t('general')
      : `${entry.categoryKey} · ${t(entry.mediated ? 'modes.mediated' : 'modes.direct')}`;
  const historyAction = (entry: FeeHistoryEntry) =>
    entry.action === 'fees.override_deleted'
      ? t('historyActions.deleted')
      : t('historyActions.saved');

  return (
    <div className="flex flex-col gap-6" data-testid="fees-page">
      <div>
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <p className="text-muted-foreground">{t('body')}</p>
      </div>

      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold">{t('general')}</h2>
          <Badge tone={general ? 'accent' : 'neutral'}>
            {t(general ? 'source.panel' : 'source.config')}
          </Badge>
        </div>
        <dl className="grid gap-2 text-sm sm:grid-cols-2" data-testid="fees-general">
          {FEE_FIELDS.map((field) => (
            <div key={field} className="flex flex-col">
              <dt className="text-muted-foreground">{t(`fields.${field}`)}</dt>
              <dd>{value(field, view.effective.fees[field])}</dd>
            </div>
          ))}
        </dl>
        <details>
          <summary className="cursor-pointer text-sm font-medium text-primary">{t('edit')}</summary>
          <div className="mt-3 flex flex-col gap-3">
            <p className="text-xs text-muted-foreground">
              {t('configValue', { rule: ruleText(view.config.fees) })}
            </p>
            <FeeForm
              market={segment}
              target={{ categoryKey: null, mediated: false }}
              defaults={general?.rule ?? {}}
              testId="fee-form-general"
            />
            {general ? (
              <ActionButton
                action={removeFeeAction.bind(null, segment, { categoryKey: null, mediated: false })}
                label={t('remove')}
                hint={t('removeHint')}
                variant="outline"
              />
            ) : null}
          </div>
        </details>
      </Card>

      <Card className="flex flex-col gap-4">
        <div>
          <h2 className="text-lg font-semibold">{t('categories')}</h2>
          <p className="text-sm text-muted-foreground">{t('categoriesHint')}</p>
        </div>
        {categoryRows(view).length === 0 ? (
          <p className="text-muted-foreground">{t('empty')}</p>
        ) : (
          <ul className="flex flex-col gap-3" data-testid="fees-categories">
            {categoryRows(view).map((row) => (
              <li
                key={overrideKey(row)}
                className="flex flex-col gap-2 rounded-md border border-border p-3"
                data-testid="fee-row"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-semibold">{row.categoryKey}</span>
                  <Badge tone="neutral">
                    {t(row.mediated ? 'modes.mediated' : 'modes.direct')}
                  </Badge>
                  <Badge tone={row.override ? 'accent' : 'neutral'}>
                    {t(row.override ? 'source.panel' : 'source.config')}
                  </Badge>
                </div>
                <p className="text-sm">{ruleText(row.effective)}</p>
                <details>
                  <summary className="cursor-pointer text-sm font-medium text-primary">
                    {t('edit')}
                  </summary>
                  <div className="mt-3 flex flex-col gap-3">
                    <p className="text-xs text-muted-foreground">
                      {t('configValue', { rule: ruleText(row.config) })}
                    </p>
                    <FeeForm
                      market={segment}
                      target={{ categoryKey: row.categoryKey, mediated: row.mediated }}
                      defaults={row.override?.rule ?? {}}
                    />
                    {row.override ? (
                      <ActionButton
                        action={removeFeeAction.bind(null, segment, {
                          categoryKey: row.categoryKey,
                          mediated: row.mediated,
                        })}
                        label={t('remove')}
                        hint={t('removeHint')}
                        variant="outline"
                      />
                    ) : null}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="flex flex-col gap-4">
        <div>
          <h2 className="text-lg font-semibold">{t('add')}</h2>
          <p className="text-sm text-muted-foreground">{t('addHint')}</p>
        </div>
        <FeeForm market={segment} target={null} defaults={{}} testId="fee-form-new" />
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t('history')}</h2>
        {view.history.length === 0 ? (
          <p className="text-muted-foreground">{t('historyEmpty')}</p>
        ) : (
          <ol className="flex flex-col gap-2 text-sm" data-testid="fees-history">
            {view.history.map((entry, index) => (
              <li key={`${entry.createdAt}-${index}`} className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">
                  {[
                    format.dateTime(entry.createdAt),
                    historyAction(entry),
                    target(entry.metadata),
                  ].join(' · ')}
                </span>
                <span>
                  {t('change', {
                    before: ruleText(entry.metadata.before),
                    after: ruleText(entry.metadata.after),
                  })}
                </span>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  );
}
