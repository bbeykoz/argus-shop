/**
 * Kategori özellik formu (ADR-0011, ADR-0013, ADR-0085): web ilan sihirbazı ve mobil hızlı ilan
 * aynı kuralı kullanır. Asıl doğrulama API'dedir (`catalog/attribute-schema.ts`).
 */

export const ATTRIBUTE_TYPES = [
  'TEXT',
  'NUMBER',
  'SELECT',
  'MULTISELECT',
  'DATE',
  'BOOLEAN',
] as const;
export type AttributeType = (typeof ATTRIBUTE_TYPES)[number];

/** Form değeri: metin alanları metin (sayı ve tarih dahil), çoklu seçim liste. */
export type FormValue = string | readonly string[];
export type AttributeForm = Readonly<Record<string, FormValue>>;

export interface AttributeShape {
  readonly key: string;
  readonly type: AttributeType;
  readonly required: boolean;
}

/** Dilin ayırıcılarıyla yazılmış sayıyı okur; okunamazsa null (`@argus/i18n` `parseNumberInput`). */
export type NumberParser = (text: string) => number | null;

const isEmpty = (value: FormValue | undefined): boolean =>
  value === undefined || (typeof value === 'string' ? value.trim() === '' : value.length === 0);

/**
 * Form alanları → API'ye gidecek değerler. Boş alanlar gönderilmez (ilanın bütün değerleri
 * birlikte gönderilir: silinen değer böylece kalkar). Sayı ve evet/hayır dönüştürülür;
 * dönüştürülemeyen değer olduğu gibi gider, API alan hatasıyla döner.
 */
export function attributePayload(
  defs: readonly AttributeShape[],
  form: AttributeForm,
  parseNumber: NumberParser,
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
    if (def.type === 'NUMBER') payload[def.key] = parseNumber(text) ?? text;
    else if (def.type === 'BOOLEAN') payload[def.key] = text === 'true';
    else payload[def.key] = text;
  }
  return payload;
}

/** Sayıyı dilin ayırıcılarıyla yazar (`@argus/i18n` `formatNumberInput`). */
export type NumberFormatter = (value: number) => string;

/** İlandaki değerler → form alanları (taslağa devam ve düzenleme). */
export function attributeFormValues(
  defs: readonly AttributeShape[],
  values: Readonly<Record<string, unknown>>,
  formatNumber: NumberFormatter,
): Record<string, FormValue> {
  const form: Record<string, FormValue> = {};
  for (const def of defs) {
    const value = values[def.key];
    if (value === undefined || value === null) continue;
    form[def.key] = Array.isArray(value)
      ? value.map(String)
      : typeof value === 'number'
        ? formatNumber(value)
        : String(value);
  }
  return form;
}

/** Doldurulmamış zorunlu alanlar (istemcide denetlenir; API ayrıca doğrular). */
export function missingAttributes(defs: readonly AttributeShape[], form: AttributeForm): string[] {
  return defs.filter((def) => def.required && isEmpty(form[def.key])).map((def) => def.key);
}

/** Bağımlı alanın üst alanı değişince bağımlı değerler zincirle silinir (model → marka). */
export function clearDependents(
  defs: readonly { readonly key: string; readonly dependsOn: string | null }[],
  form: AttributeForm,
  changed: string,
): Record<string, FormValue> {
  const next: Record<string, FormValue> = { ...form };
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

/** Bağımlı alan, üstü seçilmeden gösterilmez. */
export function visibleDefs<D extends { readonly dependsOn: string | null }>(
  defs: readonly D[],
  form: AttributeForm,
): D[] {
  return defs.filter((def) => {
    if (!def.dependsOn) return true;
    const parent = form[def.dependsOn];
    return typeof parent === 'string' && parent !== '';
  });
}
