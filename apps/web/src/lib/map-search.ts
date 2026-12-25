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
  const { page: _page, placeId: _placeId, q, ...rest } = state;
  const text = interpreted ? interpreted.text : q;
  return { ...rest, ...(text ? { q: text } : {}), ...(placeId ? { placeId } : {}), view: 'map' };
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
