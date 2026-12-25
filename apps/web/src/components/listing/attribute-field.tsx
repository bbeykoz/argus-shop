'use client';

import { Field, fieldAria, Input, Select } from '@argus/ui';
import { useTranslations } from 'next-intl';
import type { OptionView, PublicAttribute } from '../../lib/listing-api';
import type { FormValue } from '../../lib/listing-wizard';
import type { DependentOptions } from './use-dependent-options';

/**
 * Kategori şemasındaki bir alan (ADR-0011). Tip başına denetim: metin, sayı (birimle), seçim,
 * çoklu seçim, tarih, evet/hayır. Bağımlı seçimin seçenekleri üst seçimden sonra gelir.
 */
export function AttributeField({
  attribute,
  value,
  options,
  error,
  disabled,
  loading = 'idle',
  onRetry,
  onChange,
}: {
  readonly attribute: PublicAttribute;
  readonly value: FormValue | undefined;
  /** Bağımlı alanda yüklenen seçenekler; bağımsızda şemadakiler. */
  readonly options: readonly OptionView[];
  readonly error?: string | undefined;
  readonly disabled?: boolean;
  /** Bağımlı listenin durumu; `failed` ise yeniden deneme düğmesi görünür. */
  readonly loading?: DependentOptions['status'];
  readonly onRetry?: () => void;
  readonly onChange: (value: FormValue) => void;
}) {
  const t = useTranslations('web.wizard.details');
  const id = `attr-${attribute.key}`;
  const hint = attribute.hint ?? (attribute.unit ? t('unit', { unit: attribute.unit }) : undefined);
  const label = attribute.required ? attribute.name : t('optional', { name: attribute.name });
  const aria = fieldAria(id, error, hint);
  const text = typeof value === 'string' ? value : '';

  switch (attribute.type) {
    case 'SELECT':
      return (
        <Field id={id} label={label} hint={hint} error={error}>
          <Select
            {...aria}
            value={text}
            disabled={disabled || (attribute.dependsOn !== null && options.length === 0)}
            aria-busy={loading === 'loading'}
            onChange={(event) => onChange(event.target.value)}
          >
            <option value="">{loading === 'loading' ? t('loadingOptions') : t('choose')}</option>
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
          {loading === 'failed' ? (
            <p role="alert" className="flex items-center gap-2 text-xs text-danger">
              {t('optionsFailed')}
              <button
                type="button"
                className="font-medium underline"
                onClick={onRetry}
                data-testid={`${id}-retry`}
              >
                {t('retry')}
              </button>
            </p>
          ) : null}
        </Field>
      );
    case 'MULTISELECT': {
      const selected = Array.isArray(value) ? value : [];
      return (
        <fieldset className="flex flex-col gap-1.5" aria-describedby={aria['aria-describedby']}>
          <legend className="text-sm font-medium">{label}</legend>
          <div className="grid max-h-56 grid-cols-2 gap-2 overflow-y-auto rounded-md border border-input p-3 sm:grid-cols-3">
            {options.map((option) => (
              <label key={option.value} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={selected.includes(option.value)}
                  disabled={disabled}
                  onChange={(event) =>
                    onChange(
                      event.target.checked
                        ? [...selected, option.value]
                        : selected.filter((v) => v !== option.value),
                    )
                  }
                />
                {option.label}
              </label>
            ))}
          </div>
          {error ? (
            <p id={`${id}-error`} role="alert" className="text-xs font-medium text-danger">
              {error}
            </p>
          ) : hint ? (
            <p id={`${id}-hint`} className="text-xs text-muted-foreground">
              {hint}
            </p>
          ) : null}
        </fieldset>
      );
    }
    case 'BOOLEAN':
      return (
        <Field id={id} label={label} hint={hint} error={error}>
          <Select
            {...aria}
            value={text}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
          >
            <option value="">{t('choose')}</option>
            <option value="true">{t('yes')}</option>
            <option value="false">{t('no')}</option>
          </Select>
        </Field>
      );
    case 'NUMBER':
      return (
        <Field id={id} label={label} hint={hint} error={error}>
          <Input
            {...aria}
            inputMode="decimal"
            value={text}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
          />
        </Field>
      );
    case 'DATE':
      return (
        <Field id={id} label={label} hint={hint} error={error}>
          <Input
            {...aria}
            type="date"
            value={text}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
          />
        </Field>
      );
    default:
      return (
        <Field id={id} label={label} hint={hint} error={error}>
          <Input
            {...aria}
            value={text}
            maxLength={attribute.maxLength ?? 200}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
          />
        </Field>
      );
  }
}
