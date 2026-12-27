import { LOCALES, type Locale } from '@argus/types';

/** Katalog yönetimi API'sinin yanıt tipleri (`/v1/admin/:market/catalog`, ADR-0010). */
export const LISTING_TYPES = [
  'PHYSICAL',
  'REAL_ESTATE',
  'VEHICLE',
  'SERVICE',
  'JOB',
  'DIGITAL',
] as const;
export type ListingType = (typeof LISTING_TYPES)[number];

export const ATTRIBUTE_TYPES = [
  'TEXT',
  'NUMBER',
  'SELECT',
  'MULTISELECT',
  'DATE',
  'BOOLEAN',
] as const;
export type AttributeType = (typeof ATTRIBUTE_TYPES)[number];

export type LocalizedText = Partial<Record<Locale, string>>;

export interface AdminCategory {
  readonly id: string;
  readonly key: string;
  readonly parentId: string | null;
  readonly depth: number;
  readonly listingType: ListingType;
  readonly icon: string | null;
  readonly sortOrder: number;
  readonly enabled: boolean;
  readonly names: LocalizedText;
  readonly slugs: LocalizedText;
  readonly attributeCount: number;
  readonly imageUrl: string | null;
}

export interface AdminAttribute {
  readonly id: string;
  readonly key: string;
  readonly type: AttributeType;
  readonly required: boolean;
  readonly filterable: boolean;
  readonly dependsOn: string | null;
  readonly min: number | null;
  readonly max: number | null;
  readonly maxLength: number | null;
  readonly sortOrder: number;
  readonly categoryId: string;
  readonly inherited: boolean;
  readonly names: LocalizedText;
  readonly units: LocalizedText;
  readonly hints: LocalizedText;
  readonly optionCount: number;
}

export interface AdminOption {
  readonly id: string;
  readonly value: string;
  readonly parentOptionId: string | null;
  readonly sortOrder: number;
  readonly labels: LocalizedText;
  readonly descriptions: LocalizedText;
  readonly imageUrl: string | null;
}

export interface CategoryNode extends AdminCategory {
  readonly children: readonly CategoryNode[];
}

/** Seçenek alan tipleri: yalnızca bunların seçenek listesi vardır. */
export function hasOptions(type: AttributeType): boolean {
  return type === 'SELECT' || type === 'MULTISELECT';
}

/** İstenen dildeki ad; yoksa sırayla diğer diller, en son anahtar. */
export function nameIn(text: LocalizedText, locale: Locale, fallback = ''): string {
  return text[locale] ?? LOCALES.map((l) => text[l]).find(Boolean) ?? fallback;
}

/** Düz listeyi ağaca çevirir: kardeşler sıra numarasına, sonra ada göre. */
export function buildTree(
  categories: readonly AdminCategory[],
  locale: Locale,
): readonly CategoryNode[] {
  const children = new Map<string | null, AdminCategory[]>();
  const ids = new Set(categories.map((c) => c.id));
  for (const category of categories) {
    // Üstü listede olmayan (arşivlenmiş) kayıt kök sayılmaz: ağaçta görünmez.
    if (category.parentId !== null && !ids.has(category.parentId)) continue;
    const siblings = children.get(category.parentId) ?? [];
    siblings.push(category);
    children.set(category.parentId, siblings);
  }
  const build = (parentId: string | null): CategoryNode[] =>
    (children.get(parentId) ?? [])
      .toSorted(
        (a, b) =>
          a.sortOrder - b.sortOrder ||
          nameIn(a.names, locale, a.key).localeCompare(nameIn(b.names, locale, b.key), locale),
      )
      .map((category) => ({ ...category, children: build(category.id) }));
  return build(null);
}

/** Kökten başlayarak kategorinin üstleri (kendisi dahil). */
export function ancestors(categories: readonly AdminCategory[], id: string): AdminCategory[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const chain: AdminCategory[] = [];
  let current = byId.get(id);
  while (current && chain.length <= categories.length) {
    chain.unshift(current);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return chain;
}

/** Kategori ve tüm alt kategorilerinin kimlikleri (taşıma hedefinden çıkarılır). */
export function subtreeIds(categories: readonly AdminCategory[], id: string): Set<string> {
  const result = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const category of categories) {
      if (category.parentId && result.has(category.parentId) && !result.has(category.id)) {
        result.add(category.id);
        grew = true;
      }
    }
  }
  return result;
}

/** Üst kategori seçicisi için girintili ad listesi (ağaç sırasıyla). */
export function flattenTree(
  nodes: readonly CategoryNode[],
  locale: Locale,
): { readonly id: string; readonly label: string; readonly depth: number }[] {
  return nodes.flatMap((node) => [
    { id: node.id, label: nameIn(node.names, locale, node.key), depth: node.depth },
    ...flattenTree(node.children, locale),
  ]);
}

// --- Form gövdeleri ---------------------------------------------------------------------------

function field(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

/** `prefix.tr`, `prefix.bg`, `prefix.en` alanları. Boş olanlar atlanır. */
export function localized(form: FormData, prefix: string): LocalizedText {
  return Object.fromEntries(
    LOCALES.map((locale) => [locale, field(form, `${prefix}.${locale}`)]).filter(([, v]) => v),
  );
}

/**
 * Sayı alanı: boş `null`, Türkçe/Bulgarca ondalık virgül kabul edilir. Sayı değilse metin olarak
 * gönderilir; API alan hatasıyla reddeder (form o alanı işaretler).
 */
export function numberField(form: FormData, name: string): number | string | null {
  const value = field(form, name).replace(/\s/g, '');
  if (value === '') return null;
  const parsed = Number(value.replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : value;
}

function intField(form: FormData, name: string): number | string | undefined {
  const value = numberField(form, name);
  return value === null ? undefined : value;
}

const checked = (form: FormData, name: string) => form.get(name) === 'on';

/** Kategori formu → API gövdesi. Güncellemede anahtar gönderilmez (değişmez). */
export function categoryBody(form: FormData, mode: 'create' | 'update'): Record<string, unknown> {
  const parentId = field(form, 'parentId') || null;
  const listingType = field(form, 'listingType');
  const icon = field(form, 'icon');
  const slugs = localized(form, 'slugs');
  const sortOrder = intField(form, 'sortOrder');
  return {
    ...(mode === 'create' ? { key: field(form, 'key') } : {}),
    parentId,
    ...(listingType ? { listingType } : {}),
    ...(icon ? { icon } : mode === 'update' ? { icon: null } : {}),
    ...(sortOrder === undefined ? {} : { sortOrder }),
    enabled: checked(form, 'enabled'),
    names: localized(form, 'names'),
    ...(Object.keys(slugs).length > 0 ? { slugs } : {}),
  };
}

/** Alan formu → API gövdesi. Anahtar ve tip yalnızca oluştururken gönderilir. */
export function attributeBody(form: FormData, mode: 'create' | 'update'): Record<string, unknown> {
  const units = localized(form, 'units');
  const hints = localized(form, 'hints');
  const sortOrder = intField(form, 'sortOrder');
  return {
    ...(mode === 'create' ? { key: field(form, 'key'), type: field(form, 'type') } : {}),
    required: checked(form, 'required'),
    filterable: checked(form, 'filterable'),
    dependsOn: field(form, 'dependsOn') || null,
    min: numberField(form, 'min'),
    max: numberField(form, 'max'),
    maxLength: numberField(form, 'maxLength'),
    ...(sortOrder === undefined ? {} : { sortOrder }),
    names: localized(form, 'names'),
    ...(Object.keys(units).length > 0 ? { units } : {}),
    ...(Object.keys(hints).length > 0 ? { hints } : {}),
  };
}

export function optionBody(form: FormData, mode: 'create' | 'update'): Record<string, unknown> {
  const parentValue = field(form, 'parentValue');
  const sortOrder = intField(form, 'sortOrder');
  return {
    ...(mode === 'create' ? { value: field(form, 'value') } : {}),
    ...(mode === 'create' && parentValue ? { parentValue } : {}),
    labels: localized(form, 'labels'),
    ...(form.has('descriptions.tr')
      ? {
          descriptions: Object.fromEntries(
            LOCALES.map((locale) => [locale, field(form, `descriptions.${locale}`)]),
          ),
        }
      : {}),
    ...(sortOrder === undefined ? {} : { sortOrder }),
  };
}

/** Hata sonrası formu yeniden doldurmak için gönderilen düz değerler. */
export function formValues(form: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [name, value] of form.entries()) {
    if (typeof value === 'string' && !name.startsWith('$')) values[name] = value;
  }
  return values;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}
