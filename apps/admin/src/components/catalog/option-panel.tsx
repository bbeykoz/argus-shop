'use client';

import { IDLE, type FormState } from '@argus/bff';
import { LOCALES, type Locale } from '@argus/types';
import { Button } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useRef } from 'react';
import { nameIn, type AdminOption } from '../../lib/catalog';
import {
  archiveOptionAction,
  createOptionAction,
  importOptionsAction,
  updateOptionAction,
} from '../../server/actions/catalog';
import { ImageForm } from './image-form';
import { FormAlert, initial, SubmitButton, TextareaField, TextField } from '../form-parts';

/** Yeni seçenek: değer ve üç dilde etiket; bağımlı alanda üst seçenek değeri. */
export function AddOptionForm({
  market,
  attributeId,
  dependent,
}: {
  readonly market: string;
  readonly attributeId: string;
  readonly dependent: boolean;
}) {
  const t = useTranslations('admin.options');
  const tl = useTranslations('common.language');
  const [state, action] = useActionState<FormState, FormData>(
    createOptionAction.bind(null, market, attributeId),
    IDLE,
  );
  return (
    <form action={action} className="flex flex-col gap-4" noValidate data-testid="option-add">
      <FormAlert state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="value" label={t('value')} hint={t('valueHint')} state={state} required />
        {dependent ? (
          <TextField
            name="parentValue"
            label={t('parent')}
            hint={t('parentHint')}
            state={state}
            required
          />
        ) : null}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {LOCALES.map((locale) => (
          <TextField
            key={locale}
            name={`labels.${locale}`}
            label={t('label', { language: tl(locale) })}
            state={state}
            required
          />
        ))}
      </div>
      <div>
        <SubmitButton>{t('add')}</SubmitButton>
      </div>
    </form>
  );
}

function OptionRow({
  market,
  option,
  locale,
  withArt,
}: {
  readonly market: string;
  readonly option: AdminOption;
  readonly locale: Locale;
  readonly withArt: boolean;
}) {
  const t = useTranslations('admin.options');
  const tl = useTranslations('common.language');
  const [state, action] = useActionState<FormState, FormData>(
    updateOptionAction.bind(null, market, option.id),
    IDLE,
  );
  const [archived, archive] = useActionState<FormState>(
    archiveOptionAction.bind(null, market, option.id),
    IDLE,
  );
  return (
    <li className="border-t border-border py-2" data-testid="option-row">
      <details>
        <summary className="flex cursor-pointer items-center gap-3 text-sm">
          <span className="font-medium">{nameIn(option.labels, locale, option.value)}</span>
          <code className="text-muted-foreground">{option.value}</code>
        </summary>
        <form action={action} className="mt-3 flex flex-col gap-3" noValidate>
          <FormAlert state={state} />
          <div className="grid gap-3 sm:grid-cols-4">
            {LOCALES.map((l) => (
              <TextField
                key={l}
                name={`labels.${l}`}
                label={t('label', { language: tl(l) })}
                state={state}
                defaultValue={option.labels[l] ?? ''}
              />
            ))}
            <TextField
              name="sortOrder"
              label={t('sortOrder')}
              inputMode="numeric"
              state={state}
              defaultValue={initial(state, 'sortOrder', option.sortOrder)}
            />
          </div>
          {withArt ? (
            <div className="grid gap-3 sm:grid-cols-3">
              {LOCALES.map((l) => (
                <TextareaField
                  key={l}
                  name={`descriptions.${l}`}
                  label={t('description', { language: tl(l) })}
                  state={state}
                  rows={3}
                  defaultValue={option.descriptions[l] ?? ''}
                />
              ))}
            </div>
          ) : null}
          <div className="flex gap-2">
            <SubmitButton size="sm">{t('save')}</SubmitButton>
            <Button type="submit" size="sm" variant="ghost" formAction={archive}>
              {t('archive')}
            </Button>
          </div>
          <FormAlert state={archived} />
        </form>
        {withArt ? (
          <div className="mt-4 border-t border-border pt-4">
            <ImageForm market={market} kind="options" id={option.id} imageUrl={option.imageUrl} />
          </div>
        ) : null}
      </details>
    </li>
  );
}

/** Seçenek listesi; her satır açılınca düzenlenir veya arşivlenir. */
export function OptionList({
  market,
  options,
  locale,
  withArt = false,
}: {
  readonly market: string;
  readonly options: readonly AdminOption[];
  readonly locale: Locale;
  /** Oyun listesinde her satırın tanıtımı ve afişi de vardır. */
  readonly withArt?: boolean;
}) {
  const t = useTranslations('admin.options');
  if (options.length === 0) return <p className="text-sm text-muted-foreground">{t('empty')}</p>;
  return (
    <ul className="flex flex-col" data-testid="option-list">
      {options.map((option) => (
        <OptionRow
          key={option.id}
          market={market}
          option={option}
          locale={locale}
          withArt={withArt}
        />
      ))}
    </ul>
  );
}

/** CSV içe aktarma: dosya seçilirse içeriği metin alanına okunur, gönderim metinle yapılır. */
export function ImportOptionsForm({
  market,
  attributeId,
}: {
  readonly market: string;
  readonly attributeId: string;
}) {
  const t = useTranslations('admin.options.import');
  const [state, action] = useActionState<FormState, FormData>(
    importOptionsAction.bind(null, market, attributeId),
    IDLE,
  );
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <form ref={formRef} action={action} className="flex flex-col gap-3" data-testid="option-import">
      <FormAlert state={state} />
      <p className="text-sm text-muted-foreground">{t('body')}</p>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        {t('file')}
        <input
          type="file"
          accept=".csv,text/csv"
          className="text-sm"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            const area = formRef.current?.elements.namedItem('csv');
            if (file && area instanceof HTMLTextAreaElement) area.value = await file.text();
          }}
        />
      </label>
      <TextareaField name="csv" label={t('text')} state={state} rows={6} />
      <div>
        <SubmitButton variant="outline">{t('submit')}</SubmitButton>
      </div>
    </form>
  );
}
