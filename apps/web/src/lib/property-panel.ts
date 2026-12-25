import type { PropertyTabConfig, PropertyTabId } from '@argus/config';
import { parseAmountInput } from '@argus/i18n/client';
import type { Currency, Locale } from '@argus/types';
import type { CategoryNode, CategorySchema, OptionView } from './listing-api';
import type { AttributeFilter, SearchState } from './search-url';

export interface PanelField {
  readonly key: string;
  readonly type: 'SELECT' | 'NUMBER' | 'BOOLEAN';
  readonly name: string;
  readonly unit: string | null;
  readonly min: number | null;
  readonly max: number | null;
  readonly options: readonly OptionView[];
}

/** Satılık, kiralık ya da kat karşılığı: her biri kendi kategorisidir. */
export interface PanelDeal {
  readonly id: string;
  readonly name: string;
  /** Kategori anahtarının son parçası; sekme değişince aynı işlem seçili kalır. */
  readonly kind: string;
}

export interface PanelTab {
  readonly id: PropertyTabId;
  readonly name: string;
  readonly deals: readonly PanelDeal[];
  readonly fields: readonly PanelField[];
  readonly more: readonly PanelField[];
}

/** Formdaki değerler, yazıldığı gibi. Aralık alanı `area.min` ve `area.max` anahtarlarındadır. */
export interface PanelValues {
  readonly deal: string;
  readonly province: string;
  readonly district: string;
  readonly neighborhood: string;
  readonly min: string;
  readonly max: string;
  readonly attributes: Readonly<Record<string, string>>;
}

const FIELD_TYPES = ['SELECT', 'NUMBER', 'BOOLEAN'] as const;
const lastPart = (key: string) => key.split('.').at(-1)!;

/** Panelin sekmeleri; ağaçta olmayan (markette kapalı) kategori ve şemada olmayan alan atlanır. */
export function propertyTabs(
  config: readonly PropertyTabConfig[],
  root: CategoryNode,
  schemas: ReadonlyMap<string, CategorySchema>,
): PanelTab[] {
  return config.flatMap((tab) => {
    const node = root.children.find((child) => child.key === tab.categoryKey);
    if (!node) return [];
    const attributes = schemas.get(node.id)?.attributes ?? [];
    const pick = (keys: readonly string[]): PanelField[] =>
      keys.flatMap((key) => {
        const attribute = attributes.find((a) => a.key === key && a.filterable);
        const type = FIELD_TYPES.find((known) => known === attribute?.type);
        if (!attribute || !type) return [];
        const { name, unit, min, max, options } = attribute;
        return [{ key, type, name, unit, min, max, options }];
      });
    // Bölünmemiş kategori (alt kategorisi kapalı) kendisi aranır.
    const deals = node.children.length > 0 ? node.children : [node];
    return [
      {
        id: tab.id,
        name: node.name,
        deals: deals.map((deal) => ({ id: deal.id, name: deal.name, kind: lastPart(deal.key) })),
        fields: pick(tab.fields),
        more: pick(tab.more),
      },
    ];
  });
}

export const dealOf = (tab: PanelTab, kind: string): PanelDeal =>
  tab.deals.find((deal) => deal.kind === kind) ?? tab.deals[0]!;

/** Alanın formdaki değer anahtarları. */
export const valueKeys = (field: PanelField): readonly string[] =>
  field.type === 'NUMBER' ? [`${field.key}.min`, `${field.key}.max`] : [field.key];

/** Sekme değişince yer ve fiyat kalır; yeni sekmede olmayan alan, seçenek ve işlem düşer. */
export function carryOver(values: PanelValues, tab: PanelTab): PanelValues {
  const kept = [...tab.fields, ...tab.more].flatMap((field) =>
    valueKeys(field).flatMap((key) => {
      const value = values.attributes[key];
      if (!value) return [];
      if (field.type === 'SELECT' && !field.options.some((o) => o.value === value)) return [];
      return [[key, value] as const];
    }),
  );
  return { ...values, deal: dealOf(tab, values.deal).kind, attributes: Object.fromEntries(kept) };
}

/** Formdaki değerlerin araması: düğmedeki canlı ilan sayısı buna göre istenir. */
export function panelSearch(
  tab: PanelTab,
  values: PanelValues,
  { currency, locale }: { readonly currency: Currency; readonly locale: Locale },
): SearchState {
  const amount = (value: string) =>
    value ? (parseAmountInput(value, currency, locale) ?? undefined) : undefined;
  const number = (value: string | undefined) => {
    const parsed = value ? Number(value) : Number.NaN;
    return Number.isFinite(parsed) ? parsed : undefined;
  };
  const attributes: Record<string, AttributeFilter> = {};
  for (const field of [...tab.fields, ...tab.more]) {
    if (field.type === 'NUMBER') {
      const range = bounds(
        number(values.attributes[`${field.key}.min`]),
        number(values.attributes[`${field.key}.max`]),
      );
      if (range.min !== undefined || range.max !== undefined) attributes[field.key] = range;
    } else if (values.attributes[field.key]) {
      attributes[field.key] = { values: [values.attributes[field.key]!] };
    }
  }
  const price = bounds(amount(values.min), amount(values.max));
  const place = values.district || values.province;
  const q = values.neighborhood.trim();
  return {
    categoryId: dealOf(tab, values.deal).id,
    ...(place ? { placeId: place } : {}),
    ...(q ? { q } : {}),
    ...(price.min !== undefined ? { priceMin: price.min } : {}),
    ...(price.max !== undefined ? { priceMax: price.max } : {}),
    attributes,
  };
}

/** Ters yazılmış aralık düzelir (sonuç sayfası da böyle yapar). */
function bounds(
  a: number | undefined,
  b: number | undefined,
): { readonly min?: number; readonly max?: number } {
  const [min, max] = a !== undefined && b !== undefined && a > b ? [b, a] : [a, b];
  return { ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) };
}
