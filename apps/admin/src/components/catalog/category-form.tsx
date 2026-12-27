'use client';

import { IDLE, type FormState } from '@argus/bff';
import { LOCALES } from '@argus/types';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { LISTING_TYPES, type AdminCategory } from '../../lib/catalog';
import { createCategoryAction, updateCategoryAction } from '../../server/actions/catalog';
import {
  CheckboxField,
  FormAlert,
  initial,
  SelectField,
  SubmitButton,
  TextField,
} from '../form-parts';

export interface ParentChoice {
  readonly id: string;
  readonly label: string;
  readonly depth: number;
}

/** Girintili seçenek etiketi: ağaç derinliği kadar boşluk. */
function indent(choice: ParentChoice): string {
  return `${'  '.repeat(choice.depth)}${choice.label}`;
}

/**
 * Kategori formu (oluşturma ve düzenleme). Ad üç dilde zorunlu (CLAUDE.md 6.2); adres parçası
 * boşsa API addan üretir.
 */
export function CategoryForm({
  market,
  category,
  parents,
  defaultParentId,
}: {
  readonly market: string;
  readonly category?: AdminCategory;
  readonly parents: readonly ParentChoice[];
  readonly defaultParentId?: string | undefined;
}) {
  const t = useTranslations('admin.catalog');
  const tl = useTranslations('common.language');
  const bound = category
    ? updateCategoryAction.bind(null, market, category.id)
    : createCategoryAction.bind(null, market);
  const [state, action] = useActionState<FormState, FormData>(bound, IDLE);

  return (
    <form action={action} className="flex flex-col gap-4" noValidate data-testid="category-form">
      <FormAlert state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        {category ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{t('key')}</span>
            <code className="rounded-md bg-muted px-3 py-2 text-sm">{category.key}</code>
          </div>
        ) : (
          <TextField name="key" label={t('key')} hint={t('keyHint')} state={state} required />
        )}
        <SelectField
          name="parentId"
          label={t('parent')}
          state={state}
          defaultValue={category ? (category.parentId ?? '') : (defaultParentId ?? '')}
        >
          <option value="">{t('noParent')}</option>
          {parents.map((choice) => (
            <option key={choice.id} value={choice.id}>
              {indent(choice)}
            </option>
          ))}
        </SelectField>
        <SelectField
          name="listingType"
          label={t('listingType')}
          state={state}
          defaultValue={category?.listingType ?? ''}
        >
          {category ? null : <option value="">{t('inheritType')}</option>}
          {LISTING_TYPES.map((type) => (
            <option key={type} value={type}>
              {t(`listingTypes.${type}`)}
            </option>
          ))}
        </SelectField>
        <TextField
          name="sortOrder"
          label={t('sortOrder')}
          inputMode="numeric"
          state={state}
          defaultValue={initial(state, 'sortOrder', category?.sortOrder ?? 0)}
        />
      </div>
      <fieldset className="grid gap-4 sm:grid-cols-3">
        {LOCALES.map((locale) => (
          <TextField
            key={locale}
            name={`names.${locale}`}
            label={t('names', { language: tl(locale) })}
            state={state}
            defaultValue={category?.names[locale] ?? ''}
            required
          />
        ))}
      </fieldset>
      <fieldset className="grid gap-4 sm:grid-cols-3">
        {LOCALES.map((locale) => (
          <TextField
            key={locale}
            name={`slugs.${locale}`}
            label={t('slugs', { language: tl(locale) })}
            hint={t('slugHint')}
            state={state}
            defaultValue={category?.slugs[locale] ?? ''}
          />
        ))}
      </fieldset>
      <div className="grid items-end gap-4 sm:grid-cols-2">
        <TextField
          name="icon"
          label={t('icon')}
          hint={t('iconHint')}
          state={state}
          defaultValue={category?.icon ?? ''}
        />
        <CheckboxField
          name="enabled"
          label={t('enabled')}
          state={state}
          defaultChecked={category?.enabled ?? true}
        />
      </div>
      <div>
        <SubmitButton>{category ? t('save') : t('create')}</SubmitButton>
      </div>
    </form>
  );
}
