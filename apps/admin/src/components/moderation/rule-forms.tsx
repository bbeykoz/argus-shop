'use client';

import { IDLE, type FormState } from '@argus/bff';
import { LOCALES } from '@argus/types';
import { Badge } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import {
  RULE_ACTIONS,
  RULE_REASONS,
  type ModerationRule,
  type RuleTestResult,
} from '../../lib/moderation';
import {
  createRuleAction,
  testRulesAction,
  updateRuleAction,
} from '../../server/actions/moderation';
import {
  CheckboxField,
  FormAlert,
  SelectField,
  SubmitButton,
  TextareaField,
  TextField,
} from '../form-parts';

/** Kural formu (ekleme ve düzenleme). */
export function RuleForm({
  market,
  rule,
}: {
  readonly market: string;
  readonly rule?: ModerationRule;
}) {
  const t = useTranslations('admin.rules');
  const tl = useTranslations('common.language');
  const tr = useTranslations('moderation.reasons');
  const bound = rule
    ? updateRuleAction.bind(null, market, rule.id)
    : createRuleAction.bind(null, market);
  const [state, action] = useActionState<FormState, FormData>(bound, IDLE);
  return (
    <form action={action} className="flex flex-col gap-3" noValidate data-testid="rule-form">
      <FormAlert state={state} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <TextField
          name="term"
          label={t('term')}
          hint={rule ? undefined : t('termHint')}
          state={state}
          defaultValue={rule?.term ?? ''}
          required
        />
        <SelectField
          name="locale"
          label={t('locale')}
          state={state}
          defaultValue={rule?.locale ?? ''}
        >
          <option value="">{t('allLocales')}</option>
          {LOCALES.map((locale) => (
            <option key={locale} value={locale}>
              {tl(locale)}
            </option>
          ))}
        </SelectField>
        <SelectField
          name="action"
          label={t('action')}
          state={state}
          defaultValue={rule?.action ?? 'REVIEW'}
        >
          {RULE_ACTIONS.map((value) => (
            <option key={value} value={value}>
              {t(`actions.${value}`)}
            </option>
          ))}
        </SelectField>
        <SelectField
          name="reason"
          label={t('reason')}
          state={state}
          defaultValue={rule?.reason ?? 'OTHER'}
        >
          {RULE_REASONS.map((value) => (
            <option key={value} value={value}>
              {tr(value)}
            </option>
          ))}
        </SelectField>
      </div>
      <div className="flex flex-wrap gap-6">
        <CheckboxField
          name="wholeWord"
          label={t('wholeWord')}
          state={state}
          defaultChecked={rule?.wholeWord ?? false}
        />
        {rule ? (
          <CheckboxField
            name="active"
            label={t('active')}
            state={state}
            defaultChecked={rule.active}
          />
        ) : null}
      </div>
      <div>
        <SubmitButton size="sm">{rule ? t('save') : t('create')}</SubmitButton>
      </div>
    </form>
  );
}

/** Kuralları bir metinde dener; eşleşmeler ve iletişim bilgisi türleri gösterilir. */
export function RuleTestForm({ market }: { readonly market: string }) {
  const t = useTranslations('admin.rules');
  const tl = useTranslations('common.language');
  const tr = useTranslations('moderation.reasons');
  const tk = useTranslations('moderation.contactKinds');
  const [state, action] = useActionState<FormState<RuleTestResult>, FormData>(
    testRulesAction.bind(null, market),
    IDLE,
  );
  const result = state.data;
  return (
    <form action={action} className="flex flex-col gap-3" noValidate data-testid="rule-test">
      <FormAlert state={state} />
      <TextareaField name="text" label={t('test.text')} state={state} rows={3} />
      <div className="flex flex-wrap items-end gap-3">
        <SelectField name="locale" label={t('test.locale')} state={state} defaultValue="tr">
          {LOCALES.map((locale) => (
            <option key={locale} value={locale}>
              {tl(locale)}
            </option>
          ))}
        </SelectField>
        <SubmitButton variant="outline">{t('test.submit')}</SubmitButton>
      </div>
      {result ? (
        <div className="flex flex-col gap-2 text-sm" data-testid="rule-test-result" role="status">
          {result.terms.length === 0 && result.contacts.length === 0 ? (
            <p>{t('test.clean')}</p>
          ) : null}
          {result.contacts.length > 0 ? (
            <p>
              {t('test.contacts', {
                kinds: result.contacts.map((kind) => tk(kind as 'phone')).join(', '),
              })}
            </p>
          ) : null}
          {result.terms.length > 0 ? (
            <ul className="flex flex-col gap-1">
              {result.terms.map((term) => (
                <li
                  key={`${term.ruleId}-${term.excerpt}`}
                  className="flex flex-wrap items-center gap-2"
                >
                  <Badge tone={term.action === 'BLOCK' ? 'accent' : 'neutral'}>
                    {t(`actions.${term.action}`)}
                  </Badge>
                  <span>{tr(term.reason)}</span>
                  <code className="rounded bg-muted px-1">{term.excerpt}</code>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
