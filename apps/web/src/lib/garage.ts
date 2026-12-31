import type { GarageKind, GarageReminder } from '@argus/config';
import type { MoneyView, PlaceView, PublicAttribute } from './listing-api';

/** `GET /v1/me/garage` yanıtı (Garajım ve Evim, ADR-0141). */
export interface GarageItem {
  readonly id: string;
  readonly kind: GarageKind;
  readonly categoryId: string;
  readonly name: string | null;
  readonly title: string;
  readonly facts: readonly { readonly key: string; readonly name: string; readonly text: string }[];
  readonly values: Readonly<Record<string, unknown>>;
  readonly place: readonly PlaceView[] | null;
  readonly estimate: {
    readonly value: MoneyView;
    readonly low: MoneyView;
    readonly high: MoneyView;
    readonly count: number;
    readonly scope: string;
  } | null;
  readonly nextYear: MoneyView | null;
  readonly change: {
    readonly since: string;
    readonly basisPoints: number;
    readonly amountMinor: number;
  } | null;
  readonly history: readonly { readonly week: string; readonly amountMinor: number | null }[];
  readonly dates: readonly GarageDate[];
  readonly listing: { readonly id: string; readonly status: string } | null;
}

export interface GarageDate {
  readonly kind: GarageReminder;
  readonly dueOn: string | null;
  readonly daysLeft: number | null;
}

export interface GarageCategory {
  readonly id: string;
  readonly key: string;
  readonly name: string;
  readonly kind: GarageKind;
  readonly fields: readonly string[];
  readonly required: readonly string[];
  readonly dates: readonly GarageReminder[];
}

export interface GarageView {
  readonly items: readonly GarageItem[];
  readonly max: number;
  readonly currency: MoneyView['currency'];
  readonly categories: readonly GarageCategory[];
}

/** Grafik bu kadar bilinen haftadan sonra çizilir; öncesinde ne zaman geleceği yazılır. */
export const CHART_WEEKS = 3;

export const hasChart = (item: Pick<GarageItem, 'history'>): boolean =>
  item.history.filter((point) => point.amountMinor !== null).length >= CHART_WEEKS;

/** Değeri bilinenlerin toplamı; hiçbiri bilinmiyorsa null. */
export function garageTotal(
  items: readonly Pick<GarageItem, 'estimate'>[],
  currency: MoneyView['currency'],
): MoneyView | null {
  const known = items.flatMap(({ estimate }) => (estimate ? [estimate.value.amountMinor] : []));
  return known.length === 0
    ? null
    : { amountMinor: known.reduce((sum, value) => sum + value, 0), currency };
}

/** Kategori şemasından garajın sorduğu alanlar, formun sırasıyla; zorunluluk garaja göredir. */
export function garageFields(
  attributes: readonly PublicAttribute[],
  category: Pick<GarageCategory, 'fields' | 'required'>,
): PublicAttribute[] {
  return category.fields.flatMap((key) => {
    const found = attributes.find((attribute) => attribute.key === key);
    return found ? [{ ...found, required: category.required.includes(key) }] : [];
  });
}

export type DateTone = 'unknown' | 'late' | 'soon' | 'near' | 'far';

/** Son günün aciliyeti: geçti, bir hafta, bir ay, daha uzak. */
export function dateTone(daysLeft: number | null): DateTone {
  if (daysLeft === null) return 'unknown';
  if (daysLeft < 0) return 'late';
  if (daysLeft <= 7) return 'soon';
  return daysLeft <= 30 ? 'near' : 'far';
}

/** Sahnedeki çizim. */
export type GarageShape = 'car' | 'suv' | 'van' | 'motorcycle' | 'home';

export function garageShape(categoryKey: string | undefined): GarageShape {
  if (categoryKey?.startsWith('realEstate')) return 'home';
  if (categoryKey === 'vehicles.suv') return 'suv';
  if (categoryKey === 'vehicles.vans') return 'van';
  return categoryKey === 'vehicles.motorcycles' ? 'motorcycle' : 'car';
}
