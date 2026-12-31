import { formatCount, formatMoneyCompact } from '@argus/i18n/client';
import type { Locale, Money } from '@argus/types';
import type { SearchState } from './search-url';

/** `GET /v1/search/map` yanıtındaki ilçe (giydirme b4). */
export interface MapPlace {
  readonly id: string;
  readonly name: string;
  readonly province: string | null;
  readonly lat: number;
  readonly lng: number;
  readonly count: number;
  readonly minPrice: Money | null;
}

export interface MapResult {
  readonly total: number;
  /** İlçesi yazılmamış ilanlar: haritada görünmez. */
  readonly unplaced: number;
  readonly places: readonly MapPlace[];
  /** Çizilen alandaki ilçelerin kimlikleri (ADR-0142); alan çizilmediyse yok. */
  readonly area?: readonly string[];
}

/**
 * Haritanın araması: seçili yer dışındaki bütün süzgeçler. Komşu ilçeler de görünür.
 */
export function mapScope(state: SearchState): SearchState {
  const { placeId, page: _page, view: _view, sort: _sort, ...scope } = state;
  // Yer seçiliyken metindeki yer adı yorumlanmaz; yer kalkınca da yorumlanmamalı.
  return placeId ? { ...scope, interpret: false } : scope;
}

/** Haritadan ya da listeden seçilen ilçenin adresi. */
export function placeLinkState(
  state: SearchState,
  placeId: string | undefined,
  /** Metinden yer adı çıkarıldıysa kalan metin; yer artık seçilenle değişir. */
  interpreted: { readonly text: string } | null,
): SearchState {
  const { page: _page, placeId: _placeId, drawn: _drawn, q, ...rest } = state;
  const text = interpreted ? interpreted.text : q;
  return { ...rest, ...(text ? { q: text } : {}), ...(placeId ? { placeId } : {}), view: 'map' };
}

/** Haritada çizilen alanın adresi (ADR-0142); seçili yerin yerine geçer. */
export const areaLinkState = (
  state: SearchState,
  drawn: string,
  interpreted: { readonly text: string } | null,
): SearchState => ({ ...placeLinkState(state, undefined, interpreted), drawn });

interface NamedPlace {
  readonly id: string;
  readonly name: string;
}

/** Seçili yer (`loadPlaceFilter`): il ve ilçesi, ilin bütün ilçeleri. */
export interface ChosenPlace {
  readonly provinces: readonly NamedPlace[];
  readonly provinceId: string | null;
  readonly districtId: string | null;
  readonly districts: readonly NamedPlace[];
}

export interface MapSide {
  /** `listings`: arama sonucunun ilanları (sayfalı); `districts`: ilçe bağlantıları. */
  readonly kind: 'listings' | 'districts';
  readonly districts: readonly MapPlace[];
  /** İlanları listelenen yer. */
  readonly name: string | null;
}

/**
 * Haritanın yanındaki liste. İlçe seçiliyken ilanları; gösterilecek ilçe yoksa (ilanlarda yalnızca
 * il yazılı) boş liste yerine yine ilanlar. Alan çizildiyse o alanın ilanları.
 */
export function mapSide(
  places: readonly MapPlace[],
  chosen: ChosenPlace,
  area?: readonly string[],
): MapSide {
  if (area) {
    const inside = new Set(area);
    const districts = places.filter((place) => inside.has(place.id));
    return { kind: 'listings', districts, name: null };
  }
  const { provinceId, districtId } = chosen;
  const inProvince = new Set(chosen.districts.map((district) => district.id));
  const districts = provinceId ? places.filter((place) => inProvince.has(place.id)) : places;
  if (!districtId && districts.length > 0) return { kind: 'districts', districts, name: null };
  const known = districtId ? chosen.districts : chosen.provinces;
  const name = known.find((place) => place.id === (districtId ?? provinceId))?.name ?? null;
  return { kind: 'listings', districts, name };
}

export interface MapFeature {
  readonly type: 'Feature';
  readonly geometry: { readonly type: 'Point'; readonly coordinates: [number, number] };
  readonly properties: {
    readonly id: string;
    readonly count: number;
    readonly countLabel: string;
    readonly label: string;
  };
}

/** Baloncuklar: üstünde ilan sayısı, altında ilçe adı ve en düşük fiyat ("₺25 B+"). */
export function mapFeatures(places: readonly MapPlace[], locale: Locale) {
  return {
    type: 'FeatureCollection' as const,
    features: places.map((place): MapFeature => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [place.lng, place.lat] },
      properties: {
        id: place.id,
        count: place.count,
        countLabel: formatCount(place.count, locale),
        label: place.minPrice
          ? `${place.name}\n${formatMoneyCompact(place.minPrice, locale)}+`
          : place.name,
      },
    })),
  };
}

/**
 * Baloncuk yazısı için harita biçimindeki yazı tiplerinden biri: her karo sunucusunun kendi adları
 * var. Eğik yazı deniz ve ırmak adları içindir; kalın varsa o seçilir.
 */
export function mapFont(fonts: readonly unknown[]): string[] | null {
  const named = fonts.filter(
    (font): font is string[] =>
      Array.isArray(font) && font.length > 0 && font.every((name) => typeof name === 'string'),
  );
  const upright = named.filter((font) => !font.some((name) => /italic|oblique/i.test(name)));
  return upright.find((font) => /bold/i.test(font[0]!)) ?? upright[0] ?? named[0] ?? null;
}
