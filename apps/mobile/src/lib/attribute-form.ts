import { parseNumberInput } from '@argus/i18n';
import type { Locale } from '@argus/types';
import type { AttributeDef } from './api/sell-types';

/** Form değeri: metin alanları metin (sayı ve tarih dahil), çoklu seçim liste. */
export type FormValue = string | readonly string[];
export type AttributeForm = Readonly<Record<string, FormValue>>;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Form → API'ye gidecek alan değerleri (web sihirbazıyla aynı kural, ADR-0013). Boş alanlar
 * gönderilmez; sayı dilin ayırıcılarıyla okunur, evet/hayır boolean olur. Okunamayan değer
 * olduğu gibi gider: API alan hatasıyla döner.
 */
export function attributePayload(
  defs: readonly AttributeDef[],
  form: AttributeForm,
  locale: Locale,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const def of defs) {
    const value = form[def.key];
    if (value === undefined) continue;
    if (typeof value !== 'string') {
      if (value.length > 0) payload[def.key] = [...value];
      continue;
    }
    const text = value.trim();
    if (text === '') continue;
    if (def.type === 'NUMBER') payload[def.key] = parseNumberInput(text, locale) ?? text;
    else if (def.type === 'BOOLEAN') payload[def.key] = text === 'true';
    else payload[def.key] = text;
  }
  return payload;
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

/** Bağımlı alanın üst alanı değişince bağımlı değerler zincirle silinir (model → marka). */
export function setFormValue(
  defs: readonly AttributeDef[],
  form: AttributeForm,
  key: string,
  value: FormValue,
): AttributeForm {
  const next: Record<string, FormValue> = { ...form, [key]: value };
  const queue = [key];
  while (queue.length > 0) {
    const parent = queue.shift()!;
    for (const def of defs) {
      if (def.dependsOn === parent && next[def.key] !== undefined) {
        delete next[def.key];
        queue.push(def.key);
      }
    }
  }
  return next;
}

/** Bağımlı alan üstü seçilmeden gösterilmez. */
export function visibleDefs(defs: readonly AttributeDef[], form: AttributeForm): AttributeDef[] {
  return defs.filter((def) => {
    if (!def.dependsOn) return true;
    const parent = form[def.dependsOn];
    return typeof parent === 'string' && parent !== '';
  });
}
