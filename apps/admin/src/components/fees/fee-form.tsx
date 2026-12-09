'use client';

import { IDLE, type FormState } from '@argus/bff';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import {
  FEE_FIELDS,
  fieldName,
  formValue,
  NO_MAX,
  type FeeField,
  type FeeRule,
} from '../../lib/fees';
import { saveFeeAction, type FeeTarget } from '../../server/actions/fees';
import { CheckboxField, FormAlert, SubmitButton, TextField } from '../form-parts';

/**
 * İstisna formu: oranlar yüzde, tutarlar ana birim; boş alan yapılandırmadan gelir. `target`
 * yoksa yeni istisna (kategori anahtarı ve aracılık formda).
 */
export function FeeForm({
  market,
  target,
  defaults,
  testId,
}: {
  readonly market: string;
  readonly target: FeeTarget | null;
  readonly defaults: Partial<FeeRule>;
  readonly testId?: string;
}) {
  const t = useTranslations('admin.fees');
  const [state, action] = useActionState<FormState, FormData>(
    saveFeeAction.bind(null, market, target),
    IDLE,
  );
  const hint = (field: FeeField) => (field.endsWith('Bps') ? t('hints.rate') : t('hints.amount'));
  return (
    <form action={action} className="flex flex-col gap-3" noValidate data-testid={testId}>
      <FormAlert state={state} />
      {target ? null : (
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            name="categoryKey"
            label={t('categoryKey')}
            hint={t('categoryKeyHint')}
            state={state}
          />
          <div className="flex items-end pb-2">
            <CheckboxField name="mediated" label={t('mediatedLabel')} state={state} />
          </div>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {FEE_FIELDS.map((field) => (
          <TextField
            key={field}
            name={fieldName(field)}
            label={t(`fields.${field}`)}
            hint={hint(field)}
            state={state}
            inputMode="decimal"
            defaultValue={formValue(defaults, field)}
          />
        ))}
        <div className="flex items-end pb-2">
          <CheckboxField
            name={NO_MAX}
            label={t('noMax')}
            state={state}
            defaultChecked={defaults.sellerCommissionMaxMinor === null}
          />
        </div>
      </div>
      <div>
        <SubmitButton>{t('save')}</SubmitButton>
      </div>
    </form>
  );
}
