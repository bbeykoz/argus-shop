'use client';

import { IDLE, type FormState } from '@argus/bff';
import { LOCALES } from '@argus/types';
import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import { ATTRIBUTE_TYPES, type AdminAttribute, type AttributeType } from '../../lib/catalog';
import { createAttributeAction, updateAttributeAction } from '../../server/actions/catalog';
import {
  CheckboxField,
  FormAlert,
  initial,
  SelectField,
  SubmitButton,
  TextField,
} from '../form-parts';

export interface DependsOnChoice {
  readonly key: string;
  readonly label: string;
}

/**
 * Alan formu (ADR-0011). Tip yalnızca oluştururken seçilir; sayı alanında aralık ve birim, metin
 * alanında uzunluk, tekli seçimde bağlı alan gösterilir.
 */
export function AttributeForm({
  market,
  categoryId,
  attribute,
  dependsOnChoices,
}: {
  readonly market: string;
  readonly categoryId: string;
  readonly attribute?: AdminAttribute;
  /** Aynı kategoride geçerli tekli seçim alanları (kendisi hariç). */
  readonly dependsOnChoices: readonly DependsOnChoice[];
}) {
  const t = useTranslations('admin.attributes');
  const tl = useTranslations('common.language');
  const bound = attribute
    ? updateAttributeAction.bind(null, market, attribute.id)
    : createAttributeAction.bind(null, market, categoryId);
  const [state, action] = useActionState<FormState, FormData>(bound, IDLE);
  const [type, setType] = useState<AttributeType>(
    attribute?.type ?? (state.values?.type as AttributeType | undefined) ?? 'TEXT',
  );

  return (
    <form action={action} className="flex flex-col gap-4" noValidate data-testid="attribute-form">
      <FormAlert state={state} />
      <div className="grid gap-4 sm:grid-cols-3">
        {attribute ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{t('key')}</span>
            <code className="rounded-md bg-muted px-3 py-2 text-sm">{attribute.key}</code>
          </div>
        ) : (
          <TextField name="key" label={t('key')} hint={t('keyHint')} state={state} required />
        )}
        {attribute ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{t('type')}</span>
            <span className="rounded-md bg-muted px-3 py-2 text-sm">{t(`types.${type}`)}</span>
          </div>
        ) : (
          <SelectField
            name="type"
            label={t('type')}
            state={state}
            value={type}
            onChange={(event) => setType(event.target.value as AttributeType)}
          >
            {ATTRIBUTE_TYPES.map((value) => (
              <option key={value} value={value}>
                {t(`types.${value}`)}
              </option>
            ))}
          </SelectField>
        )}
        <TextField
          name="sortOrder"
          label={t('sortOrder')}
          inputMode="numeric"
          state={state}
          defaultValue={initial(state, 'sortOrder', attribute?.sortOrder ?? 0)}
        />
      </div>
      <fieldset className="grid gap-4 sm:grid-cols-3">
        {LOCALES.map((locale) => (
          <TextField
            key={locale}
            name={`names.${locale}`}
            label={`${t('name')} (${tl(locale)})`}
            state={state}
            defaultValue={attribute?.names[locale] ?? ''}
            required
          />
        ))}
      </fieldset>
      <div className="flex flex-wrap gap-6">
        <CheckboxField
          name="required"
          label={t('required')}
          state={state}
          defaultChecked={attribute?.required ?? false}
        />
        <CheckboxField
          name="filterable"
          label={t('filterable')}
          state={state}
          defaultChecked={attribute?.filterable ?? false}
        />
      </div>
      {type === 'NUMBER' ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              name="min"
              label={t('min')}
              inputMode="decimal"
              state={state}
              defaultValue={initial(state, 'min', attribute?.min)}
            />
            <TextField
              name="max"
              label={t('max')}
              inputMode="decimal"
              state={state}
              defaultValue={initial(state, 'max', attribute?.max)}
            />
          </div>
          <fieldset className="grid gap-4 sm:grid-cols-3">
            {LOCALES.map((locale) => (
              <TextField
                key={locale}
                name={`units.${locale}`}
                label={t('units', { language: tl(locale) })}
                state={state}
                defaultValue={attribute?.units[locale] ?? ''}
              />
            ))}
          </fieldset>
        </>
      ) : null}
      {type === 'TEXT' ? (
        <TextField
          name="maxLength"
          label={t('maxLength')}
          inputMode="numeric"
          state={state}
          className="sm:w-1/3"
          defaultValue={initial(state, 'maxLength', attribute?.maxLength)}
        />
      ) : null}
      {(type === 'SELECT' || type === 'NUMBER') && dependsOnChoices.length > 0 ? (
        <SelectField
          name="dependsOn"
          label={t('dependsOn')}
          hint={t('dependsOnHint')}
          state={state}
          className="sm:w-1/2"
          defaultValue={attribute?.dependsOn ?? ''}
        >
          <option value="">{t('noDependsOn')}</option>
          {dependsOnChoices.map((choice) => (
            <option key={choice.key} value={choice.key}>
              {choice.label}
            </option>
          ))}
        </SelectField>
      ) : null}
      <fieldset className="grid gap-4 sm:grid-cols-3">
        {LOCALES.map((locale) => (
          <TextField
            key={locale}
            name={`hints.${locale}`}
            label={t('hints', { language: tl(locale) })}
            state={state}
            defaultValue={attribute?.hints[locale] ?? ''}
          />
        ))}
      </fieldset>
      <div>
        <SubmitButton>{attribute ? t('save') : t('create')}</SubmitButton>
      </div>
    </form>
  );
}
