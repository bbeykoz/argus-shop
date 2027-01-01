/**
 * Haritada çizilen alan (ADR-0142). Adreste ve kayıtlı aramada kısa bir yazıdır: sırayla enlem ve
 * boylamlar, aralarında `_` (`41.012_29.034_40.9_29.1_…`). Alan kendiliğinden kapanır: son nokta
 * ilkine bağlanır.
 */
export interface AreaPoint {
  readonly lat: number;
  readonly lng: number;
}

export const AREA_POINTS_MIN = 3;
/** Çizim bu kadar noktaya sadeleştirilir; adres kısa kalır. */
export const AREA_POINTS_MAX = 40;
/** En uzun alan yazısı: 40 noktanın 80 sayısı ve araları. */
export const AREA_TEXT_MAX = 800;

const NUMBER = /^-?\d{1,3}(?:\.\d{1,3})?$/;
/** Üç basamak yaklaşık 100 metredir: ilan zaten ilçe merkezinde gösterilir. */
const short = (value: number) => String(Math.round(value * 1000) / 1000);

export const encodeArea = (points: readonly AreaPoint[]): string =>
  points.map(({ lat, lng }) => `${short(lat)}_${short(lng)}`).join('_');

/** Yazıdan alan; bozuk, çok kısa ya da çok uzun yazıda null. */
export function decodeArea(text: string | undefined): AreaPoint[] | null {
  if (!text || text.length > AREA_TEXT_MAX) return null;
  const parts = text.split('_');
  if (parts.length % 2 !== 0 || !parts.every((part) => NUMBER.test(part))) return null;
  const points: AreaPoint[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    points.push({ lat: Number(parts[i]), lng: Number(parts[i + 1]) });
  }
  const valid = points.every(({ lat, lng }) => Math.abs(lat) <= 90 && Math.abs(lng) <= 180);
  return valid && points.length >= AREA_POINTS_MIN && points.length <= AREA_POINTS_MAX
    ? points
    : null;
}

/** Nokta alanın içinde mi: noktadan doğuya giden ışın kenarları tek sayıda keser. */
export function insideArea({ lat, lng }: AreaPoint, area: readonly AreaPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = area.length - 1; i < area.length; j = i, i += 1) {
    const a = area[i]!;
    const b = area[j]!;
    if (
      a.lat > lat !== b.lat > lat &&
      lng < ((b.lng - a.lng) * (lat - a.lat)) / (b.lat - a.lat) + a.lng
    ) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Alanın içindeki yerler. Hiçbirinin merkezi içeride değilse (bir ilçenin köşesi çizilmiştir) alana
 * en yakın yer: kişi boş sonuç yerine çizdiği semtin ilçesini görür.
 */
export function placesInArea<T extends AreaPoint>(
  places: readonly T[],
  area: readonly AreaPoint[],
): T[] {
  const inside = places.filter((place) => insideArea(place, area));
  if (inside.length > 0 || places.length === 0) return inside;
  const lat = area.reduce((sum, point) => sum + point.lat, 0) / area.length;
  const lng = area.reduce((sum, point) => sum + point.lng, 0) / area.length;
  // Boylam dereceleri kuzeye gittikçe daralır.
  const narrow = Math.cos((lat * Math.PI) / 180);
  const distance = (place: T) => (place.lat - lat) ** 2 + ((place.lng - lng) * narrow) ** 2;
  return [places.reduce((best, place) => (distance(place) < distance(best) ? place : best))];
}

/** Noktanın `a`–`b` doğru parçasına uzaklığının karesi. */
function offset(point: AreaPoint, a: AreaPoint, b: AreaPoint): number {
  const dLat = b.lat - a.lat;
  const dLng = b.lng - a.lng;
  const length = dLat ** 2 + dLng ** 2;
  const along =
    length === 0
      ? 0
      : Math.min(
          1,
          Math.max(0, ((point.lat - a.lat) * dLat + (point.lng - a.lng) * dLng) / length),
        );
  return (point.lat - a.lat - along * dLat) ** 2 + (point.lng - a.lng - along * dLng) ** 2;
}

/** Çizginin biçimini bozmadan nokta azaltır (Douglas-Peucker). */
function thin(points: readonly AreaPoint[], tolerance: number): AreaPoint[] {
  if (points.length < 3) return [...points];
  const first = points[0]!;
  const last = points.at(-1)!;
  let far = 0;
  let index = 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const away = offset(points[i]!, first, last);
    if (away > far) {
      far = away;
      index = i;
    }
  }
  if (far <= tolerance ** 2) return [first, last];
  return [
    ...thin(points.slice(0, index + 1), tolerance).slice(0, -1),
    ...thin(points.slice(index), tolerance),
  ];
}

/** Elle çizilen sık noktalı çizgi, en çok `AREA_POINTS_MAX` noktaya; `tolerance` noktaların birimiyle. */
export function simplifyArea(points: readonly AreaPoint[], tolerance: number): AreaPoint[] {
  let result = thin(points, tolerance);
  for (let step = tolerance * 1.5; result.length > AREA_POINTS_MAX; step *= 1.5) {
    result = thin(points, step);
  }
  return result;
}
