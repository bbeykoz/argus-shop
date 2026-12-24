import { formatNumberInput, parseNumberInput } from '@argus/i18n';
import {
  attributeFormValues as sharedFormValues,
  attributePayload as sharedPayload,
  clearDependents,
  type AttributeForm,
  type FormValue,
  type Locale,
} from '@argus/types';
import type { AttributeDef } from './api/sell-types';

/** Ortak form kuralları `@argus/types` içinde (web sihirbazıyla aynı, ADR-0085). */
export { visibleDefs, type AttributeForm, type FormValue } from '@argus/types';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** İlandaki ham değerler → form alanları (taslağa devam); sayı dilin ayırıcılarıyla yazılır. */
export function attributeFormValues(
  defs: readonly AttributeDef[],
  values: Readonly<Record<string, unknown>>,
  locale: Locale,
): AttributeForm {
  return sharedFormValues(defs, values, (value) => formatNumberInput(value, locale));
}

/** Form → API'ye gidecek alan değerleri; sayı dilin ayırıcılarıyla okunur. */
export function attributePayload(
  defs: readonly AttributeDef[],
  form: AttributeForm,
  locale: Locale,
): Record<string, unknown> {
  return sharedPayload(defs, form, (text) => parseNumberInput(text, locale));
}

/** Alan sorunları: zorunlu boş alan, okunamayan veya sınır dışı sayı, biçimsiz tarih. */
export function attributeIssues(
  defs: readonly AttributeDef[],
  form: AttributeForm,
  locale: Locale,
): Record<string, 'required' | 'number' | 'range' | 'date' | 'length'> {
  const issues: Record<string, 'required' | 'number' | 'range' | 'date' | 'length'> = {};
  for (const def of defs) {
    const value = form[def.key];
    const empty =
      value === undefined || (typeof value === 'string' ? value.trim() === '' : value.length === 0);
    if (empty) {
      if (def.required) issues[def.key] = 'required';
      continue;
    }
    if (typeof value !== 'string') continue;
    const text = value.trim();
    if (def.type === 'NUMBER') {
      const number = parseNumberInput(text, locale);
      if (number === null) issues[def.key] = 'number';
      else if ((def.min !== null && number < def.min) || (def.max !== null && number > def.max)) {
        issues[def.key] = 'range';
      }
    } else if (def.type === 'DATE' && !DATE.test(text)) {
      issues[def.key] = 'date';
    } else if (def.type === 'TEXT' && def.maxLength !== null && text.length > def.maxLength) {
      issues[def.key] = 'length';
    }
  }
  return issues;
}

/** Değeri yazar; bağımlı alanların değerleri zincirle silinir (model → marka). */
export function setFormValue(
  defs: readonly AttributeDef[],
  form: AttributeForm,
  key: string,
  value: FormValue,
): AttributeForm {
  return clearDependents(defs, { ...form, [key]: value }, key);
}
