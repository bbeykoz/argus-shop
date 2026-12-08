import { formatNumberInput, parseNumberInput } from '@argus/i18n';
import { placeRequired, type ListingType, type Locale } from '@argus/types';
import type { AttributeType } from './listing-api';

/** Sihirbaz adımları; konum dijital üründe yoktur. */
export const WIZARD_STEPS = [
  'category',
  'details',
  'photos',
  'price',
  'location',
  'delivery',
  'preview',
] as const;
export type WizardStep = (typeof WIZARD_STEPS)[number];

export function wizardSteps(type: ListingType): WizardStep[] {
  return WIZARD_STEPS.filter((step) => step !== 'location' || placeRequired(type));
}

/** Adres çubuğundaki adım; bilinmiyorsa (veya bu tipte yoksa) bilgiler adımı. */
export function parseStep(value: unknown, steps: readonly WizardStep[]): WizardStep {
  return steps.find((step) => step === value) ?? 'details';
}

export function nextStep(step: WizardStep, steps: readonly WizardStep[]): WizardStep {
  return steps[Math.min(steps.indexOf(step) + 1, steps.length - 1)] ?? 'preview';
}

export function previousStep(step: WizardStep, steps: readonly WizardStep[]): WizardStep | null {
  const index = steps.indexOf(step);
  return index > 0 ? (steps[index - 1] ?? null) : null;
}

/** API'nin hata alanı hangi adımda düzeltilir? */
export function stepForField(field: string): WizardStep {
  if (field === 'categoryId') return 'category';
  if (field === 'photos') return 'photos';
  if (['priceMinor', 'negotiable', 'swap'].includes(field)) return 'price';
  if (['placeId', 'neighborhood'].includes(field)) return 'location';
  if (['delivery', 'safePayment'].includes(field)) return 'delivery';
  return 'details';
}

export interface AttributeShape {
  readonly key: string;
  readonly type: AttributeType;
  readonly required: boolean;
}

/** Form değeri: metin alanları metin, çoklu seçim liste. */
export type FormValue = string | readonly string[];

/** İlandaki değerler → form alanları. */
export function attributeFormValues(
  defs: readonly AttributeShape[],
  values: Readonly<Record<string, unknown>>,
  locale: Locale,
): Record<string, FormValue> {
  const form: Record<string, FormValue> = {};
  for (const def of defs) {
    const value = values[def.key];
    if (value === undefined || value === null) continue;
    form[def.key] = Array.isArray(value)
      ? value.map(String)
      : typeof value === 'number'
        ? formatNumberInput(value, locale)
        : String(value);
  }
  return form;
}

/**
 * Form alanları → API'ye gidecek değerler. Boş alanlar gönderilmez (ilanın bütün değerleri
 * birlikte gönderilir: silinen değer böylece kalkar). Sayı (arayüz dilinin ayırıcılarıyla) ve
 * evet/hayır dönüştürülür; dönüştürülemeyen değer olduğu gibi gider, API alan hatasıyla döner.
 */
export function attributePayload(
  defs: readonly AttributeShape[],
  form: Readonly<Record<string, FormValue>>,
  locale: Locale,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const def of defs) {
    const value = form[def.key];
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      if (value.length > 0) payload[def.key] = [...value];
      continue;
    }
    const text = (value as string).trim();
    if (text === '') continue;
    if (def.type === 'NUMBER') {
      payload[def.key] = parseNumberInput(text, locale) ?? text;
    } else if (def.type === 'BOOLEAN') {
      payload[def.key] = text === 'true';
    } else {
      payload[def.key] = text;
    }
  }
  return payload;
}

/** Doldurulmamış zorunlu alanlar (adım geçişinde istemcide denetlenir; API ayrıca doğrular). */
export function missingAttributes(
  defs: readonly AttributeShape[],
  form: Readonly<Record<string, FormValue>>,
): string[] {
  return defs
    .filter((def) => def.required)
    .filter((def) => {
      const value = form[def.key];
      return value === undefined || (Array.isArray(value) ? value.length === 0 : value === '');
    })
    .map((def) => def.key);
}

/** Bağımlı alanın üst alanı değişince bağımlı değer(ler) silinir (model → marka). */
export function clearDependents(
  defs: readonly (AttributeShape & { readonly dependsOn: string | null })[],
  form: Readonly<Record<string, FormValue>>,
  changed: string,
): Record<string, FormValue> {
  const next = { ...form };
  const queue = [changed];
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
