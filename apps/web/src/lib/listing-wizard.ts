import { formatNumberInput, parseNumberInput } from '@argus/i18n';
import {
  attributePayload as sharedPayload,
  placeRequired,
  type AttributeShape,
  type FormValue,
  type ListingType,
  type Locale,
} from '@argus/types';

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

export {
  clearDependents,
  missingAttributes,
  type AttributeShape,
  type FormValue,
} from '@argus/types';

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

/** Form alanları → API'ye gidecek değerler; sayı arayüz dilinin ayırıcılarıyla okunur. */
export function attributePayload(
  defs: readonly AttributeShape[],
  form: Readonly<Record<string, FormValue>>,
  locale: Locale,
): Record<string, unknown> {
  return sharedPayload(defs, form, (text) => parseNumberInput(text, locale));
}
