import { SKIN_EXTERIOR, SKIN_FLOAT, wearFits } from '@argus/config';
import type { AttributeType } from '@argus/types';
import type { FieldIssue } from '../common/app.exception.js';

export type { AttributeType } from '@argus/types';

/** Bir kategoride geçerli (miras alınmış veya kendi) alan tanımı. */
export interface AttributeDef {
  readonly id: string;
  readonly categoryId: string;
  readonly key: string;
  readonly type: AttributeType;
  readonly required: boolean;
  readonly filterable: boolean;
  readonly dependsOn: string | null;
  readonly minValue: number | null;
  readonly maxValue: number | null;
  readonly maxLength: number | null;
  readonly sortOrder: number;
  /** Seçenekleri bu alandan gelir (giydirme b3): SUV'nin markaları otomobilinkidir. */
  readonly optionsFromId?: string | null;
}

/** Seçenekleri tutan alanın kimliği. */
export const optionsOwnerId = (def: Pick<AttributeDef, 'id' | 'optionsFromId'>): string =>
  def.optionsFromId ?? def.id;

export interface OptionRef {
  readonly id: string;
  readonly value: string;
  readonly parentOptionId: string | null;
}

/** Metin alanlarında sınır verilmemişse. */
export const DEFAULT_TEXT_MAX = 200;
export const MAX_MULTISELECT = 50;

/**
 * Alan mirası: kök → yaprak sırasıyla verilen kategori alanları birleştirilir; aynı anahtar
 * alttaki tanımla ezilir. Sonuç `sortOrder`, eşitlikte anahtar sırasıyla.
 */
export function mergeAttributes(levels: readonly (readonly AttributeDef[])[]): AttributeDef[] {
  const byKey = new Map<string, AttributeDef>();
  for (const level of levels) for (const def of level) byKey.set(def.key, def);
  return [...byKey.values()].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.key.localeCompare(b.key),
  );
}

/** Alanları bağımlılık sırasına koyar: üst alan her zaman önce gelir (marka, seri, model). */
export function byDependency<T extends { readonly key: string; readonly dependsOn: string | null }>(
  defs: readonly T[],
): T[] {
  const byKey = new Map(defs.map((def) => [def.key, def]));
  const depth = (def: T): number => {
    let level = 0;
    // Panelde kurulmuş döngü sonsuza gitmesin: alan sayısından derin zincir olamaz.
    for (let at: T | undefined = def; at?.dependsOn && level <= defs.length; level += 1) {
      at = byKey.get(at.dependsOn);
    }
    return level;
  };
  return defs
    .map((def) => ({ def, level: depth(def) }))
    .sort((a, b) => a.level - b.level)
    .map(({ def }) => def);
}

export type AttributeValue = string | number | boolean | readonly string[];

export type ValidationResult =
  | { readonly ok: true; readonly values: Readonly<Record<string, AttributeValue>> }
  | { readonly ok: false; readonly issues: readonly FieldIssue[] };

function isEmpty(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === 'string' && value.trim() === '') ||
    (Array.isArray(value) && value.length === 0)
  );
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const NUMERIC = /^-?\d{1,15}(\.\d{1,6})?$/;

/**
 * İlanın alan değerlerini kategori şemasına göre doğrular ve normalleştirir (ADR-0011).
 * Bilinmeyen anahtar, tip, sınır, seçenek ve bağımlı seçim (model → seri → marka) denetlenir. Hata
 * alanları `attributes.<anahtar>` biçiminde, kodlar istemcinin çevirdiği zod kodlarıyla aynıdır.
 * `partial`: taslak kaydı; yalnızca girilen değerler denetlenir.
 */
export function validateAttributes(
  defs: readonly AttributeDef[],
  options: ReadonlyMap<string, readonly OptionRef[]>,
  input: unknown,
  { partial = false }: { readonly partial?: boolean } = {},
): ValidationResult {
  const issues: FieldIssue[] = [];
  const issue = (key: string, code: string) => issues.push({ field: `attributes.${key}`, code });
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { ok: false, issues: [{ field: 'attributes', code: 'invalid_type' }] };
  }
  const raw = input as Record<string, unknown>;
  const known = new Set(defs.map((def) => def.key));
  for (const key of Object.keys(raw)) if (!known.has(key)) issue(key, 'unrecognized_keys');

  const values: Record<string, AttributeValue> = {};
  const chosenOption = new Map<string, OptionRef>();
  // Bağımlı alanlar üst alandan sonra denetlensin.
  for (const def of byDependency(defs)) {
    const value = raw[def.key];
    if (isEmpty(value)) {
      // Taslakta eksik zorunlu alan hata değildir; yayınlarken tam doğrulanır.
      if (def.required && !partial) issue(def.key, 'invalid_type');
      continue;
    }
    // Seçimli olmayan bağımlı alan (skinin aşınma değeri) üst seçim yapılmadan yazılamaz.
    if (def.dependsOn !== null && def.type !== 'SELECT' && !chosenOption.has(def.dependsOn)) {
      issue(def.key, 'invalid_value');
      continue;
    }
    const choices = options.get(def.id) ?? [];
    switch (def.type) {
      case 'TEXT': {
        if (typeof value !== 'string') {
          issue(def.key, 'invalid_type');
          break;
        }
        const text = value.trim();
        if (text.length > (def.maxLength ?? DEFAULT_TEXT_MAX)) issue(def.key, 'too_big');
        else values[def.key] = text;
        break;
      }
      case 'NUMBER': {
        const number =
          typeof value === 'number'
            ? value
            : typeof value === 'string' && NUMERIC.test(value.trim())
              ? Number(value.trim())
              : Number.NaN;
        if (!Number.isFinite(number)) issue(def.key, 'invalid_type');
        else if (def.minValue !== null && number < def.minValue) issue(def.key, 'too_small');
        else if (def.maxValue !== null && number > def.maxValue) issue(def.key, 'too_big');
        else values[def.key] = number;
        break;
      }
      case 'BOOLEAN': {
        if (typeof value === 'boolean') values[def.key] = value;
        else if (value === 'true' || value === 'false') values[def.key] = value === 'true';
        else issue(def.key, 'invalid_type');
        break;
      }
      case 'DATE': {
        const valid =
          typeof value === 'string' &&
          DATE.test(value) &&
          new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);
        if (valid) values[def.key] = value;
        else issue(def.key, 'invalid_format');
        break;
      }
      case 'SELECT': {
        const option =
          typeof value === 'string' ? choices.find((o) => o.value === value) : undefined;
        if (!option) {
          issue(def.key, 'invalid_value');
          break;
        }
        if (def.dependsOn !== null) {
          const parent = chosenOption.get(def.dependsOn);
          if (!parent || option.parentOptionId !== parent.id) {
            issue(def.key, 'invalid_value');
            break;
          }
        }
        chosenOption.set(def.key, option);
        values[def.key] = option.value;
        break;
      }
      case 'MULTISELECT': {
        const list = Array.isArray(value) ? value : [value];
        const allowed = new Set(choices.map((o) => o.value));
        const unique = [...new Set(list)];
        if (unique.length > MAX_MULTISELECT) issue(def.key, 'too_big');
        else if (!unique.every((v) => typeof v === 'string' && allowed.has(v))) {
          issue(def.key, 'invalid_value');
        } else values[def.key] = unique as string[];
        break;
      }
    }
  }
  const wear = values[SKIN_FLOAT];
  if (typeof wear === 'number' && !wearFits(values[SKIN_EXTERIOR], wear)) {
    issue(SKIN_FLOAT, 'invalid_value');
  }
  return issues.length > 0 ? { ok: false, issues } : { ok: true, values };
}
