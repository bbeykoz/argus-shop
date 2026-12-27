/**
 * Market ayarları ekranı (Faz 8l, ADR-0064): API görünümünün tipleri, JSON şemasından alan
 * ağacı, kilitli yol denetimi ve değer farkı. Saf fonksiyonlar; sunucu ve istemci ortak kullanır.
 */

export interface SettingsSection {
  readonly section: string;
  readonly public: boolean;
  readonly defaults: unknown;
  readonly override: unknown;
  readonly effective: unknown;
  readonly version: number;
  readonly invalid: boolean;
  readonly updatedAt: string | null;
  readonly updatedBy: string | null;
  readonly schema: JsonSchema;
}

export interface SettingsView {
  readonly market: string;
  readonly locked: readonly string[];
  readonly sections: readonly SettingsSection[];
}

export interface SettingChange {
  readonly id: string;
  readonly section: string;
  readonly before: unknown;
  readonly after: unknown;
  readonly version: number;
  readonly reason: string;
  readonly revertOfId: string | null;
  readonly actor: string;
  readonly createdAt: string;
}

export interface JsonSchema {
  readonly type?: string | readonly string[];
  readonly properties?: Readonly<Record<string, JsonSchema>>;
  readonly enum?: readonly unknown[];
  readonly minimum?: number;
  readonly maximum?: number;
  readonly exclusiveMinimum?: number;
  readonly exclusiveMaximum?: number;
  readonly anyOf?: readonly JsonSchema[];
  /** Öğeleri bu alanla birleşen dizi (`@argus/config` ayar birleştirmesi). */
  readonly mergeBy?: string;
}

export type FieldNode =
  | { readonly kind: 'group'; readonly path: string; readonly children: readonly FieldNode[] }
  | {
      readonly kind: 'number';
      readonly path: string;
      readonly integer: boolean;
      readonly min?: number;
      readonly max?: number;
    }
  | { readonly kind: 'boolean'; readonly path: string }
  | { readonly kind: 'enum'; readonly path: string; readonly options: readonly string[] }
  | { readonly kind: 'text'; readonly path: string }
  /** Mağaza paketleri: fiyat tablosu (giydirme d5). */
  | { readonly kind: 'plans'; readonly path: string }
  /** Ana sayfa afişleri (vitrin 1). */
  | { readonly kind: 'slides'; readonly path: string }
  | { readonly kind: 'json'; readonly path: string };

/**
 * JSON şemasından form alanları. Nesne alanları gruplanır; sayı, açma/kapama, seçenek ve metin
 * doğrudan düzenlenir; kayıt (record), dizi ve birleşik tipler JSON olarak düzenlenir.
 */
export function fieldTree(schema: JsonSchema, path: string): FieldNode {
  if (schema.type === 'object' && schema.properties) {
    return {
      kind: 'group',
      path,
      children: Object.entries(schema.properties).map(([key, child]) =>
        fieldTree(child, `${path}.${key}`),
      ),
    };
  }
  if (schema.enum && schema.enum.every((v) => typeof v === 'string')) {
    return { kind: 'enum', path, options: schema.enum as string[] };
  }
  if (schema.type === 'integer' || schema.type === 'number') {
    const min = schema.minimum ?? schema.exclusiveMinimum;
    const max = schema.maximum ?? schema.exclusiveMaximum;
    return {
      kind: 'number',
      path,
      integer: schema.type === 'integer',
      ...(min === undefined || Math.abs(min) > Number.MAX_SAFE_INTEGER ? {} : { min }),
      ...(max === undefined || Math.abs(max) > Number.MAX_SAFE_INTEGER ? {} : { max }),
    };
  }
  if (schema.type === 'boolean') return { kind: 'boolean', path };
  if (schema.type === 'string') return { kind: 'text', path };
  if (schema.type === 'array' && schema.mergeBy === 'code') return { kind: 'plans', path };
  if (schema.type === 'array' && schema.mergeBy === 'id') return { kind: 'slides', path };
  return { kind: 'json', path };
}

/** Ağaçtaki bütün yollar (gruplar dahil), sırayla. */
export function fieldPaths(node: FieldNode): string[] {
  return node.kind === 'group' ? [node.path, ...node.children.flatMap(fieldPaths)] : [node.path];
}

/** Yol kilitli mi: kilitli yolun kendisi ya da altındaki bir alan. */
export const isLocked = (path: string, locked: readonly string[]): boolean =>
  locked.some((l) => path === l || path.startsWith(`${l}.`));

/** Grup içinde kilitli bir alan var mı (grubu tümüyle kilitlemeden işaret için). */
export const containsLocked = (path: string, locked: readonly string[]): boolean =>
  locked.some((l) => l.startsWith(`${path}.`));

/** Çeviri anahtarı: `listing.photos.max` → `listing__photos__max` (next-intl noktayı böler). */
export const labelKey = (path: string): string => path.replaceAll('.', '__');

type Plain = Record<string, unknown>;
const isPlain = (value: unknown): value is Plain =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => equal(item, b[i]));
  }
  if (isPlain(a) && isPlain(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].every((key) => equal(a[key], b[key]));
  }
  return false;
}

/** Bölüm değerinde yolun karşılığı (`section` kökü). */
export function valueAt(value: unknown, path: string, section: string): unknown {
  if (path === section) return value;
  const keys = path.slice(section.length + 1).split('.');
  return keys.reduce<unknown>((node, key) => (isPlain(node) ? node[key] : undefined), value);
}

/** Yola yeni değer yazılmış kopya (değişmeyen dallar paylaşılır). */
export function withValue(value: unknown, path: string, section: string, next: unknown): unknown {
  if (path === section) return next;
  const [key, ...rest] = path.slice(section.length + 1).split('.') as [string, ...string[]];
  const node = isPlain(value) ? value : {};
  return {
    ...node,
    [key]: rest.length ? withValue(node[key], `${key}.${rest.join('.')}`, key, next) : next,
  };
}

export interface ValueChange {
  readonly path: string;
  readonly before: unknown;
  readonly after: unknown;
}

/** Öğeleri `code`, `months` veya `id` ile tanınan dizi, anahtarı alan adı olan nesneye çevrilir. */
function keyedItems(value: unknown): Plain | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const key = ['code', 'months', 'id'].find((k) =>
    value.every((item) => isPlain(item) && k in item),
  );
  if (!key) return null;
  return Object.fromEntries((value as Plain[]).map(({ [key]: id, ...rest }) => [String(id), rest]));
}

/** Paket farkının yolu: `stores.plans.<kod>[.periods.<ay>].<alan>`. */
export function planPath(
  path: string,
): { readonly code: string; readonly months: number | null; readonly field: string } | null {
  const match = /^stores\.plans\.(\w+)(?:\.periods\.(\d+))?\.(\w+)/.exec(path);
  return match
    ? { code: match[1]!, months: match[2] ? Number(match[2]) : null, field: match[3]! }
    : null;
}

/**
 * İki değer arasındaki yaprak farkları: nesneler alan alan, anahtarlı diziler öğe öğe, diğerleri
 * bütün karşılaştırılır.
 * Önce/sonra farklarında (geçmiş) eksik alan "dosya değeri" demektir (`undefined`).
 */
export function changes(before: unknown, after: unknown, path: string): ValueChange[] {
  const [a, b] = [keyedItems(before), keyedItems(after)];
  if ((a || before === undefined) && (b || after === undefined) && (a || b)) {
    return changes(a ?? undefined, b ?? undefined, path);
  }
  if (isPlain(before) && isPlain(after)) {
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
    return keys.flatMap((key) => changes(before[key], after[key], `${path}.${key}`));
  }
  if (before === undefined && isPlain(after)) return changes({}, after, path);
  if (after === undefined && isPlain(before)) return changes(before, {}, path);
  return equal(before, after) ? [] : [{ path, before, after }];
}

/** Gösterim: sayı ve metin olduğu gibi, diğerleri tek satır JSON. */
export const displayValue = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
    ? String(value)
    : JSON.stringify(value);

/** JSON alanının metni (girintili). */
export const jsonText = (value: unknown): string => JSON.stringify(value, null, 2);

/** API alan yolu (`listing.durationDays`) ekrandaki alanla aynı. Bölüm dışı yollar genel hata. */
export const fieldOfIssue = (path: string, section: string): string | null =>
  path === section || path.startsWith(`${section}.`) ? path : null;

/** Ekranda ayrı mesajı olan alan hatası kodları (API: zod kodu ya da kilit/şema dışı alan). */
export const SETTING_ISSUE_CODES = [
  'too_small',
  'too_big',
  'invalid_type',
  'invalid_value',
  'invalid_format',
  'locked',
  'unknown',
  'default',
] as const;

/** Alan adının son ekine göre birim ipucu (baz puan, alt birim tutar, bayt). */
export function unitOf(path: string): 'bps' | 'minor' | 'bytes' | null {
  const key = path.slice(path.lastIndexOf('.') + 1);
  if (key.endsWith('Bps')) return 'bps';
  if (key.endsWith('Minor')) return 'minor';
  if (key.endsWith('Bytes')) return 'bytes';
  return null;
}

/**
 * Alan adı için en yakın etiketli yol ve kalan anahtarlar (JSON alanının içindeki değişiklik:
 * `ads.slots.HOME_TOP` → `ads.slots` + `HOME_TOP`).
 */
export function labelPath(
  path: string,
  known: ReadonlySet<string>,
): { readonly path: string; readonly rest: string } {
  let current = path;
  while (!known.has(current) && current.includes('.')) {
    current = current.slice(0, current.lastIndexOf('.'));
  }
  return { path: current, rest: path.slice(current.length + 1) };
}
