import { Alert, Badge, Button, Card, Input, Select } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { ActionButton } from '../../../../components/action-button';
import { RuleForm, RuleTestForm } from '../../../../components/moderation/rule-forms';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import { RULE_ACTIONS, RULE_REASONS, ruleQuery } from '../../../../lib/moderation';
import { marketSegment } from '../../../../lib/staff';
import { deleteRuleAction } from '../../../../server/actions/moderation';
import { staffAccess } from '../../../../server/guard';
import { loadRules } from '../../../../server/moderation';

/** Moderasyon kuralları (ADMIN): liste, süzgeç, ekleme, düzenleme, silme, deneme. */
export default async function RulesPage({
  params,
  searchParams,
}: PageProps<'/[locale]/[market]/rules'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'ADMIN');
  if (!access.ok) return <NoAccess />;
  const query = await searchParams;
  const t = await getTranslations();
  const result = await loadRules(access.market, ruleQuery(query));
  const value = (key: string) => (typeof query[key] === 'string' ? (query[key] as string) : '');
  const base = `/${marketSegment(access.market)}/rules`;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t('admin.rules.title')}</h1>
        <p className="text-muted-foreground">{t('admin.rules.body')}</p>
      </div>

      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t('admin.rules.test.title')}</h2>
        <p className="text-sm text-muted-foreground">{t('admin.rules.test.body')}</p>
        <RuleTestForm market={segment} />
      </Card>

      <Card className="flex flex-col gap-3" data-testid="rule-new">
        <h2 className="text-lg font-semibold">{t('admin.rules.new')}</h2>
        <RuleForm market={segment} />
      </Card>

      <Card className="flex flex-col gap-4">
        <form method="get" className="flex flex-wrap items-end gap-3" data-testid="rule-filter">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            {t('admin.rules.search')}
            <Input name="q" defaultValue={value('q')} className="w-48" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            {t('admin.rules.reason')}
            <Select name="reason" defaultValue={value('reason')} className="w-48">
              <option value="">{t('admin.rules.any')}</option>
              {RULE_REASONS.map((reason) => (
                <option key={reason} value={reason}>
                  {t(`moderation.reasons.${reason}`)}
                </option>
              ))}
            </Select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            {t('admin.rules.action')}
            <Select name="action" defaultValue={value('action')} className="w-40">
              <option value="">{t('admin.rules.any')}</option>
              {RULE_ACTIONS.map((action) => (
                <option key={action} value={action}>
                  {t(`admin.rules.actions.${action}`)}
                </option>
              ))}
            </Select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            {t('admin.rules.state')}
            <Select name="active" defaultValue={value('active')} className="w-32">
              <option value="">{t('admin.rules.any')}</option>
              <option value="true">{t('admin.rules.active')}</option>
              <option value="false">{t('admin.rules.inactive')}</option>
            </Select>
          </label>
          <Button type="submit" variant="outline">
            {t('admin.rules.filter')}
          </Button>
        </form>

        {!result.ok ? (
          <Alert tone="danger">{result.error.message}</Alert>
        ) : result.data.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('admin.rules.empty')}</p>
        ) : (
          <ul className="flex flex-col" data-testid="rule-list">
            {result.data.items.map((rule) => (
              <li key={rule.id} className="border-t border-border py-2" data-testid="rule-row">
                <details>
                  <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-sm">
                    <code className="font-semibold">{rule.term}</code>
                    <Badge tone={rule.action === 'BLOCK' ? 'accent' : 'neutral'}>
                      {t(`admin.rules.actions.${rule.action}`)}
                    </Badge>
                    <span>{t(`moderation.reasons.${rule.reason}`)}</span>
                    <span className="text-muted-foreground">
                      {rule.locale
                        ? t(`common.language.${rule.locale}`)
                        : t('admin.rules.allLocales')}
                    </span>
                    {rule.active ? null : <Badge>{t('admin.rules.inactive')}</Badge>}
                  </summary>
                  <div className="mt-3 flex flex-col gap-3">
                    <RuleForm market={segment} rule={rule} />
                    <ActionButton
                      action={deleteRuleAction.bind(null, segment, rule.id)}
                      label={t('admin.rules.delete')}
                      variant="ghost"
                      size="sm"
                    />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
        {result.ok && result.data.nextCursor ? (
          <Link
            href={`${base}${ruleQuery({ ...query, cursor: result.data.nextCursor })}`}
            className="self-start text-sm font-medium text-primary hover:underline"
          >
            {t('admin.rules.next')}
          </Link>
        ) : null}
      </Card>
    </div>
  );
}
