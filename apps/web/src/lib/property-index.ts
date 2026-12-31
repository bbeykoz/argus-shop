import type { MoneyView } from './listing-api';

/** `GET /v1/property-index` yanıtı (rakip farkı 4, ADR-0132). */
export interface IndexStat {
  readonly median: MoneyView;
  /** İlanların ortadaki yarısı bu iki tutar arasındadır. */
  readonly low: MoneyView;
  readonly high: MoneyView;
  readonly count: number;
}

export interface IndexArea {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly lat: number | null;
  readonly lng: number | null;
  readonly sale: IndexStat | null;
  readonly rent: IndexStat | null;
}

export interface PropertyIndex {
  readonly path: readonly { readonly id: string; readonly name: string; readonly slug: string }[];
  readonly currency: MoneyView['currency'];
  readonly sale: IndexStat | null;
  readonly rent: IndexStat | null;
  readonly years: number | null;
  readonly change: { readonly sale: number | null; readonly rent: number | null };
  readonly areas: readonly IndexArea[];
  readonly dots: readonly LngLat[];
  readonly history: readonly {
    readonly week: string;
    readonly sale: number | null;
    readonly rent: number | null;
  }[];
  readonly categories: { readonly sale: string | null; readonly rent: string | null };
}

export const INDEX_KINDS = ['sale', 'rent'] as const;
export type IndexKind = (typeof INDEX_KINDS)[number];
type LngLat = readonly [number, number];

/** Grafik için gereken en az haftalık kayıt. */
const HISTORY_MIN = 4;

export function indexApiPath([city, district]: readonly string[]): string {
  const query = new URLSearchParams();
  if (city) query.set('city', city);
  if (district) query.set('district', district);
  return `/v1/property-index${query.size > 0 ? `?${query}` : ''}`;
}

/** Yerin endeks sayfası: ülke, il ya da ilçe. */
export function indexHref([city, district]: readonly string[]) {
  if (city && district) {
    return {
      pathname: '/property-index/[city]/[district]',
      params: { city, district },
    } as const;
  }
  if (city) return { pathname: '/property-index/[city]', params: { city } } as const;
  return { pathname: '/property-index' } as const;
}

export interface Projection {
  /** En / boy. */
  readonly aspect: number;
  /** Haritadaki yer, kenarlara göre yüzde. */
  readonly at: (point: LngLat) => { readonly x: number; readonly y: number };
}

/** Kenarda kalan yüzde: uçtaki daireler ve adları sığsın. */
const MARGIN = 7;
const ASPECT = { min: 1.3, max: 2.1 };
/** Tek noktalı yerde bile harita bir alan gösterir (derece). */
const MIN_SPAN = 0.05;
const round2 = (value: number) => Math.round(value * 100) / 100;

/**
 * Düz izdüşüm: boylam, orta enlemin kosinüsüyle daraltılır. Ülke ve il ölçeğinde sapma gözle
 * görülmez. Harita çok yatık ya da dik yerde oranı sınırlar, içerik ortada kalır.
 */
export function projection(points: readonly LngLat[]): Projection | null {
  if (points.length === 0) return null;
  const [west, east] = extent(points.map(([lng]) => lng));
  const [south, north] = extent(points.map(([, lat]) => lat));
  const middle = { lng: (west + east) / 2, lat: (south + north) / 2 };
  const squeeze = Math.cos((middle.lat * Math.PI) / 180);
  const width = Math.max(MIN_SPAN, (east - west) * squeeze);
  const height = Math.max(MIN_SPAN, north - south);
  const aspect = Math.min(ASPECT.max, Math.max(ASPECT.min, width / height));
  const span = Math.max(height, width / aspect);
  const inner = 100 - 2 * MARGIN;
  return {
    aspect: round2(aspect),
    at: ([lng, lat]) => ({
      x: round2(50 + (((lng - middle.lng) * squeeze) / (span * aspect)) * inner),
      y: round2(50 - ((lat - middle.lat) / span) * inner),
    }),
  };
}

function extent(values: readonly number[]): [number, number] {
  return values.reduce<[number, number]>(
    ([low, high], value) => [Math.min(low, value), Math.max(high, value)],
    [Infinity, -Infinity],
  );
}

/** Zemin noktaları tek çizgide (`viewBox`: 0 0 100×oran 100); her nokta yuvarlak uçlu bir çizgi. */
export function dotPath(dots: readonly LngLat[], { aspect, at }: Projection): string {
  return dots
    .map((dot) => {
      const { x, y } = at(dot);
      return `M${Math.round(x * aspect * 10) / 10} ${Math.round(y * 10) / 10}h0`;
    })
    .join('');
}

/** Renk basamağı sayısı: açık (ucuz) → koyu (pahalı), tek renk. */
export const SHADES = 5;
const MARK = { min: 16, extra: 28 };
/** Haritanın iki ekrandaki yaklaşık genişliği (px); ad yerleşimi buna göre. */
const LABEL_WIDTH = { wide: 780, narrow: 340 };

/** Adın daireye göre yeri; sırayla denenir. */
const LABEL_SIDES = ['below', 'above', 'right', 'left'] as const;
export type LabelSide = (typeof LABEL_SIDES)[number];

export interface IndexMark {
  readonly x: number;
  readonly y: number;
  /** Dairenin geniş ekrandaki çapı (px); alanı ilan sayısıyla orantılı. */
  readonly size: number;
  /** Adın iki ekrandaki yeri; hiçbir yere sığmayan ad yazılmaz (null), listede hepsi vardır. */
  readonly wide: LabelSide | null;
  readonly narrow: LabelSide | null;
}

export interface IndexRow {
  readonly slug: string;
  readonly name: string;
  readonly median: MoneyView;
  readonly count: number;
  /** En pahalı yere göre yüzde (çubuk). */
  readonly share: number;
  readonly shade: number;
  readonly mark: IndexMark | null;
}

/** Fiyatı bilinen yerler, pahalıdan ucuza; haritadaki yerleriyle. */
export function indexRows(
  areas: readonly IndexArea[],
  kind: IndexKind,
  map: Projection | null,
): IndexRow[] {
  const known = areas
    .flatMap((area) => (area[kind] ? [{ area, stat: area[kind] }] : []))
    .sort((a, b) => b.stat.median.amountMinor - a.stat.median.amountMinor);
  const top = known[0]?.stat.median.amountMinor ?? 1;
  const most = Math.max(1, ...known.map(({ stat }) => stat.count));
  const marks = known.map(({ area, stat }) =>
    map && area.lat !== null && area.lng !== null
      ? {
          ...map.at([area.lng, area.lat]),
          size: Math.round(MARK.min + MARK.extra * Math.sqrt(stat.count / most)),
          name: area.name,
          count: stat.count,
        }
      : null,
  );
  const placed = marks.filter((mark) => mark !== null);
  const wide = map && labelled(placed, LABEL_WIDTH.wide, map.aspect, 1);
  const narrow = map && labelled(placed, LABEL_WIDTH.narrow, map.aspect, NARROW_SCALE);
  return known.map(({ area, stat }, i) => {
    const mark = marks[i];
    return {
      slug: area.slug,
      name: area.name,
      median: stat.median,
      count: stat.count,
      share: Math.max(2, Math.round((stat.median.amountMinor / top) * 100)),
      shade:
        known.length === 1
          ? SHADES - 1
          : SHADES - 1 - Math.round(((SHADES - 1) * i) / (known.length - 1)),
      mark: mark
        ? {
            x: mark.x,
            y: mark.y,
            size: mark.size,
            wide: wide?.get(mark) ?? null,
            narrow: narrow?.get(mark) ?? null,
          }
        : null,
    };
  });
}

/** Telefonda daireler küçülür (`.index-mark` ile aynı oran). */
const NARROW_SCALE = 0.6;

interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

const apart = (a: Box, b: Box) =>
  a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;

const LABEL_HEIGHT = 17;

/** Dairenin dört yanındaki ad kutusu (`.index-mark-name` ile aynı yerler). */
function labelBox(side: LabelSide, circle: Box, width: number): Box {
  const x = (circle.left + circle.right) / 2;
  const y = (circle.top + circle.bottom) / 2;
  if (side === 'below' || side === 'above') {
    const top = side === 'below' ? circle.bottom : circle.top - LABEL_HEIGHT;
    return { left: x - width / 2, right: x + width / 2, top, bottom: top + LABEL_HEIGHT };
  }
  const left = side === 'right' ? circle.right : circle.left - width;
  return { left, right: left + width, top: y - LABEL_HEIGHT / 2, bottom: y + LABEL_HEIGHT / 2 };
}

/** Çok ilanlı yerin adı önce yerleşir. Başka ada, daireye ya da kenara değen yer kullanılmaz. */
function labelled<T extends { x: number; y: number; size: number; name: string; count: number }>(
  marks: readonly T[],
  width: number,
  aspect: number,
  scale: number,
): Map<T, LabelSide> {
  const height = width / aspect;
  const circle = (mark: T): Box => {
    const radius = (mark.size * scale) / 2;
    const [x, y] = [(mark.x / 100) * width, (mark.y / 100) * height];
    return { left: x - radius, right: x + radius, top: y - radius, bottom: y + radius };
  };
  const circles = new Map(marks.map((mark) => [mark, circle(mark)]));
  const result = new Map<T, LabelSide>();
  const taken: Box[] = [];
  for (const mark of marks.toSorted((a, b) => b.count - a.count)) {
    const own = circles.get(mark)!;
    const free = (box: Box) =>
      box.left >= 0 &&
      box.right <= width &&
      box.top >= 0 &&
      box.bottom <= height &&
      taken.every((other) => apart(box, other)) &&
      [...circles].every(([other, area]) => other === mark || apart(box, area));
    for (const side of LABEL_SIDES) {
      const box = labelBox(side, own, mark.name.length * 6.6 + 6);
      if (!free(box)) continue;
      result.set(mark, side);
      taken.push(box);
      break;
    }
  }
  return result;
}

/** Grafik çizilecek kadar kayıt var mı? */
export const hasHistory = (view: Pick<PropertyIndex, 'history'>, kind: IndexKind): boolean =>
  view.history.filter((point) => point[kind] !== null).length >= HISTORY_MIN;

/** Üç anlamlı basamak: tahmin kuruşuna kadar yazılmaz. */
export function roughAmount({ amountMinor, currency }: MoneyView, times: number): MoneyView {
  const value = amountMinor * times;
  const step = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, value))) - 2);
  return { amountMinor: Math.round(value / step) * step, currency };
}

/** Evin tahmini değeri: ortadaki ilanların aralığı ve ortancası, metrekareyle çarpılı. */
export function homeEstimate(stat: Pick<IndexStat, 'low' | 'median' | 'high'>, area: number) {
  return {
    low: roughAmount(stat.low, area),
    median: roughAmount(stat.median, area),
    high: roughAmount(stat.high, area),
  };
}
