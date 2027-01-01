/**
 * Beden tablosu (rakip 1, ADR-0118): modada bedenin ölçüsü ve diğer ülkelerdeki karşılığı. Değerler
 * yaygın kullanılan yaklaşık ölçülerdir; markaların kendi kalıbı farklı olabilir. Satırın `size`
 * değeri katalogdaki `size` seçeneğidir.
 */
export type SizeMeasure = 'chest' | 'waist' | 'hip' | 'foot';
export type SizeRange = readonly [min: number, max: number];

export interface SizeRow {
  readonly size: string;
  readonly eu: string;
  readonly uk: string;
  readonly us: string;
  /** Santimetre; ayakkabıda ayak boyu. */
  readonly cm: Readonly<Partial<Record<SizeMeasure, SizeRange>>>;
}

export interface SizeGuide {
  readonly id: 'womenClothing' | 'menClothing' | 'womenShoes' | 'menShoes';
  readonly measures: readonly SizeMeasure[];
  readonly rows: readonly SizeRow[];
}

const clothing =
  (measures: readonly SizeMeasure[]) =>
  (size: string, eu: string, uk: string, us: string, ...ranges: SizeRange[]): SizeRow => ({
    size,
    eu,
    uk,
    us,
    cm: Object.fromEntries(measures.map((measure, i) => [measure, ranges[i]!])),
  });
const women = clothing(['chest', 'waist', 'hip']);
const men = clothing(['chest', 'waist']);

/** Numaranın ayak boyu: bir numara 2/3 cm'dir (Paris noktası), payla birlikte. */
const footOf = (eu: number): SizeRange => {
  const cm = (size: number) => Math.round((size / 1.5 - 1.5) * 10) / 10;
  return [cm(eu - 1), cm(eu)];
};
const shoes = (from: number, rows: readonly (readonly [uk: string, us: string])[]): SizeRow[] =>
  rows.map(([uk, us], i) => ({
    size: String(from + i),
    eu: String(from + i),
    uk,
    us,
    cm: { foot: footOf(from + i) },
  }));

const WOMEN_CLOTHING: SizeGuide = {
  id: 'womenClothing',
  measures: ['chest', 'waist', 'hip'],
  rows: [
    women('xs', '34', '6', '2', [80, 84], [62, 66], [86, 90]),
    women('s', '36', '8', '4', [84, 88], [66, 70], [90, 94]),
    women('m', '38', '10', '6', [88, 92], [70, 74], [94, 98]),
    women('l', '40', '12', '8', [92, 96], [74, 78], [98, 102]),
    women('xl', '42', '14', '10', [96, 102], [78, 84], [102, 108]),
    women('xxl', '44', '16', '12', [102, 108], [84, 90], [108, 114]),
  ],
};
const MEN_CLOTHING: SizeGuide = {
  id: 'menClothing',
  measures: ['chest', 'waist'],
  rows: [
    men('xs', '44', '34', '34', [84, 88], [72, 76]),
    men('s', '46', '36', '36', [88, 94], [76, 82]),
    men('m', '48-50', '38-40', '38-40', [94, 100], [82, 88]),
    men('l', '52', '42', '42', [100, 106], [88, 94]),
    men('xl', '54', '44', '44', [106, 112], [94, 100]),
    men('xxl', '56', '46', '46', [112, 118], [100, 106]),
  ],
};
const WOMEN_SHOES: SizeGuide = {
  id: 'womenShoes',
  measures: ['foot'],
  rows: shoes(35, [
    ['2.5', '5'],
    ['3.5', '6'],
    ['4', '6.5'],
    ['5', '7.5'],
    ['6', '8.5'],
    ['6.5', '9'],
    ['7.5', '10'],
    ['8', '10.5'],
  ]),
};
const MEN_SHOES: SizeGuide = {
  id: 'menShoes',
  measures: ['foot'],
  rows: shoes(39, [
    ['5.5', '6.5'],
    ['6', '7'],
    ['7', '8'],
    ['7.5', '8.5'],
    ['8.5', '9.5'],
    ['9', '10'],
    ['10', '11'],
    ['11', '12'],
  ]),
};

/** Kategori yolu öneki → tablo. İç giyimin (sütyen, çorap) kendi ölçüsü var, tablosu yok. */
const BY_CATEGORY: Readonly<Record<string, SizeGuide | null>> = {
  'fashion.women': WOMEN_CLOTHING,
  'fashion.men': MEN_CLOTHING,
  'fashion.shoes.women': WOMEN_SHOES,
  'fashion.shoes.men': MEN_SHOES,
  'fashion.women.underwear': null,
  'fashion.men.underwear': null,
};

/** Kişinin kaydedebildiği beden grupları (ADR-0150): tablo ve süzülen kategori. */
export const SIZE_GROUPS: readonly { readonly guide: SizeGuide; readonly categoryKey: string }[] =
  Object.entries(BY_CATEGORY).flatMap(([categoryKey, guide]) =>
    guide ? [{ guide, categoryKey }] : [],
  );

/** Kategorinin altında kalan beden grupları: moda kökünde dördü, ayakkabıda ikisi. */
export const sizeGroupsUnder = (categoryKey: string) =>
  SIZE_GROUPS.filter((group) => group.categoryKey.startsWith(`${categoryKey}.`));

/** İlanın kategorisine (yaprak anahtarı) uyan beden tablosu; yoksa null. */
export function sizeGuideFor(categoryKey: string): SizeGuide | null {
  const prefix = Object.keys(BY_CATEGORY)
    .filter((key) => categoryKey === key || categoryKey.startsWith(`${key}.`))
    .sort((a, b) => b.length - a.length)[0];
  return prefix ? BY_CATEGORY[prefix]! : null;
}

/**
 * Ölçülere uyan en küçük beden: girilen her ölçü bedenin üst sınırına sığar. Ölçü yoksa ya da
 * tablodan büyükse null.
 */
export function suggestSize(
  guide: SizeGuide,
  measured: Readonly<Partial<Record<SizeMeasure, number>>>,
): SizeRow | null {
  const given = guide.measures.flatMap((measure) => {
    const value = measured[measure];
    return value !== undefined && Number.isFinite(value) && value > 0
      ? [[measure, value] as const]
      : [];
  });
  if (given.length === 0) return null;
  return (
    guide.rows.find((row) => given.every(([measure, value]) => value <= row.cm[measure]![1])) ??
    null
  );
}
