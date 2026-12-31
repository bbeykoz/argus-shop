import type { estypes } from '@elastic/elasticsearch';
import type { Market } from '@argus/types';
import { VECTOR_SIZE } from '../photo-search/photo-vector.js';

/**
 * İlan dizininin ayarları ve eşlemesi (ADR-0019). Her market kendi dizinindedir; uygulama
 * takma ada (`<önek>-listings-tr`) yazar ve okur, asıl dizin sürümlüdür
 * (`<önek>-listings-tr-20261208120000000`). Eşleme değişince yeniden dizinleme yeni dizini kurar
 * ve takma adı kesintisiz taşır.
 *
 * Metin alanlarının ana alt alanı `fold`: Kiril harfler Bulgaristan'ın resmî transliterasyonuyla
 * Latin'e çevrilir, aksanlar ve Türkçe harfler sadeleşir. Böylece "telefon" ve "телефон",
 * "kadin" ve "kadın" aynı terimdir. Dile özgü alt alanlar (`tr`, `bg`, `en`) kök bulur.
 */

/**
 * Eşleme sürümü: alan eklenince artırılır; uygulama açılışta eski sürümü yeniden kurar.
 * 2: doping bitiş tarihleri (Faz 8e). 4: favori sayısı, popüler sıralaması (giydirme a).
 * 5: satır önizleme fotoğrafları `photoKeys` (giydirme b1). 6: boya/değişen özeti (giydirme b2).
 * 7: ürün kartı markası ve kargo bedava (giydirme c). 8: stok, satış adedi, fiyat düşüşü (d3).
 * 9: ilan videosu rozeti (rakip 3b). 10: vitrin fotoğrafının görsel özeti (rakip 3c).
 * 11: düşüşün yüzdesi (rakip farkı 3). 12: konutun metrekare fiyatı (rakip farkı 4).
 * 13: ilan numarası ve dijital ilanın teslim süresi (göze çarpanlar 7).
 */
export const INDEX_MAPPING_VERSION = 13;

export function aliasName(prefix: string, market: Market): string {
  return `${prefix}-listings-${market.toLowerCase()}`;
}

/** Yeni asıl dizin adı: takma ad + zaman damgası (yyyymmddhhmmssSSS, UTC). */
export function versionedName(prefix: string, market: Market, now = new Date()): string {
  const stamp = now.toISOString().replace(/\D/g, '').slice(0, 17);
  return `${aliasName(prefix, market)}-${stamp}`;
}

/**
 * Bulgaristan'ın resmî transliterasyonu (Транслитерация закон, 2009): her Kiril harfin Latin
 * karşılığı. Kelime sonundaki "ия" ayrıca "ia" olur (`bg_ia` filtresi).
 */
const BG_LATIN: Readonly<Record<string, string>> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sht',
  ъ: 'a',
  ь: 'y',
  ю: 'yu',
  я: 'ya',
};

export const BG_LATIN_MAPPINGS: readonly string[] = Object.entries(BG_LATIN).flatMap(
  ([cyrillic, latin]) => [
    `${cyrillic} => ${latin}`,
    `${cyrillic.toUpperCase()} => ${latin.charAt(0).toUpperCase()}${latin.slice(1)}`,
  ],
);

/** Metin alanı: `fold` ana analizör, dile özgü kök bulan alt alanlar, rakamlı yazım alt alanı. */
const TEXT_FIELD: estypes.MappingProperty = {
  type: 'text',
  analyzer: 'fold',
  search_analyzer: 'fold_search',
  fields: {
    tr: { type: 'text', analyzer: 'text_tr' },
    bg: { type: 'text', analyzer: 'text_bg' },
    en: { type: 'text', analyzer: 'text_en' },
    digits: { type: 'text', analyzer: 'fold_digits' },
  },
};

export interface IndexOptions {
  readonly replicas: number;
  /** Eş anlamlı dosyaları imajda var mı (testlerde düz ES imajı da kullanılabilir). */
  readonly synonyms: boolean;
}

export function indexSettings(options: IndexOptions): estypes.IndicesIndexSettings {
  const synonymFilters = options.synonyms ? ['synonyms'] : [];
  return {
    number_of_shards: 1,
    number_of_replicas: options.replicas,
    refresh_interval: '1s',
    'mapping.total_fields.limit': 2000,
    analysis: {
      char_filter: {
        // "2+1" tek terim kalır (oda sayısı); standart ayırıcı onu "2" ve "1" diye böler.
        plus_join: {
          type: 'pattern_replace',
          pattern: '(\\d)\\s*\\+\\s*(\\d)',
          replacement: '$1plus$2',
        },
        bg_ia: {
          type: 'pattern_replace',
          pattern: '([иИ])([яЯ])(?!\\p{L})',
          replacement: 'ia',
        },
        bg_latin: { type: 'mapping', mappings: [...BG_LATIN_MAPPINGS] },
        // Rakamlı Bulgarca yazım ("4erna" = черна, "6apka" = шапка): yalnızca harfe bitişik.
        bg_digit_4: {
          type: 'pattern_replace',
          pattern: '(?<=\\p{L})4|4(?=\\p{L})',
          replacement: 'ch',
        },
        bg_digit_6: {
          type: 'pattern_replace',
          pattern: '(?<=\\p{L})6|6(?=\\p{L})',
          replacement: 'sh',
        },
        tr_dotless: { type: 'mapping', mappings: ['ı => i', 'İ => i'] },
      },
      filter: {
        // Bulgarca dışındaki Kiril ve diğer yazılar (ör. Rusça ы, э) için genel dönüşüm.
        any_latin: { type: 'icu_transform', id: 'Any-Latin' },
        tr_lowercase: { type: 'lowercase', language: 'turkish' },
        tr_stop: { type: 'stop', stopwords: '_turkish_' },
        tr_stem: { type: 'stemmer', language: 'turkish' },
        bg_stop: { type: 'stop', stopwords: '_bulgarian_' },
        bg_stem: { type: 'stemmer', language: 'bulgarian' },
        en_stop: { type: 'stop', stopwords: '_english_' },
        en_stem: { type: 'stemmer', language: 'english' },
        en_possessive: { type: 'stemmer', language: 'possessive_english' },
        // Üç dilin eş anlamlıları imajda tek dosyada (infra/elasticsearch): zincirlenen
        // `synonym_graph` filtreleri birbirinin çıktısını okuyamaz.
        ...(options.synonyms
          ? {
              synonyms: {
                type: 'synonym_graph',
                synonyms_path: 'synonyms/all.txt',
                updateable: true,
                lenient: true,
              },
            }
          : {}),
      },
      analyzer: {
        fold: {
          type: 'custom',
          char_filter: ['plus_join', 'tr_dotless', 'bg_ia', 'bg_latin'],
          tokenizer: 'standard',
          filter: ['any_latin', 'icu_folding'],
        },
        fold_search: {
          type: 'custom',
          char_filter: ['plus_join', 'tr_dotless', 'bg_ia', 'bg_latin'],
          tokenizer: 'standard',
          filter: ['any_latin', 'icu_folding', ...synonymFilters],
        },
        fold_digits: {
          type: 'custom',
          char_filter: ['plus_join', 'bg_digit_4', 'bg_digit_6', 'tr_dotless', 'bg_ia', 'bg_latin'],
          tokenizer: 'standard',
          filter: ['any_latin', 'icu_folding'],
        },
        text_tr: {
          type: 'custom',
          char_filter: ['plus_join'],
          tokenizer: 'standard',
          filter: ['apostrophe', 'tr_lowercase', 'tr_stop', 'tr_stem'],
        },
        text_bg: {
          type: 'custom',
          char_filter: ['plus_join'],
          tokenizer: 'standard',
          filter: ['lowercase', 'bg_stop', 'bg_stem'],
        },
        text_en: {
          type: 'custom',
          char_filter: ['plus_join'],
          tokenizer: 'standard',
          filter: ['en_possessive', 'lowercase', 'en_stop', 'en_stem'],
        },
      },
    },
  };
}

export const INDEX_MAPPINGS: estypes.MappingTypeMapping = {
  dynamic: 'strict',
  _meta: { mappingVersion: INDEX_MAPPING_VERSION },
  dynamic_templates: [
    { attr_number: { path_match: 'attrs.n_*', mapping: { type: 'double' } } },
    { attr_keyword: { path_match: 'attrs.k_*', mapping: { type: 'keyword' } } },
    { attr_boolean: { path_match: 'attrs.b_*', mapping: { type: 'boolean' } } },
    { attr_date: { path_match: 'attrs.d_*', mapping: { type: 'date' } } },
  ],
  properties: {
    id: { type: 'keyword' },
    number: { type: 'keyword' },
    title: TEXT_FIELD,
    description: TEXT_FIELD,
    categoryText: TEXT_FIELD,
    attributeText: TEXT_FIELD,
    placeText: TEXT_FIELD,
    originalLocale: { type: 'keyword' },
    categoryId: { type: 'keyword' },
    categoryPath: { type: 'keyword' },
    listingType: { type: 'keyword' },
    attrs: { type: 'object', dynamic: true },
    priceMinor: { type: 'long' },
    currency: { type: 'keyword' },
    negotiable: { type: 'boolean' },
    swap: { type: 'boolean' },
    delivery: { type: 'keyword' },
    safePayment: { type: 'boolean' },
    placeId: { type: 'keyword' },
    placePath: { type: 'keyword' },
    location: { type: 'geo_point' },
    sellerId: { type: 'keyword' },
    sellerBusiness: { type: 'boolean' },
    photoCount: { type: 'short' },
    hasVideo: { type: 'boolean' },
    favoriteCount: { type: 'integer' },
    stock: { type: 'integer', index: false, doc_values: false },
    soldCount: { type: 'integer' },
    deliverySeconds: { type: 'integer' },
    dropFromMinor: { type: 'long', index: false, doc_values: false },
    dropUntil: { type: 'date' },
    dropPercent: { type: 'short' },
    areaPriceMinor: { type: 'long' },
    coverKey: { type: 'keyword', index: false, doc_values: false },
    coverVector: {
      type: 'dense_vector',
      dims: VECTOR_SIZE,
      element_type: 'byte',
      similarity: 'cosine',
    },
    photoKeys: { type: 'keyword', index: false, doc_values: false },
    bodyKnown: { type: 'boolean' },
    bodyReplaced: { type: 'boolean' },
    bodyPainted: { type: 'boolean' },
    brand: { type: 'keyword', index: false, doc_values: false },
    freeShipping: { type: 'boolean' },
    publishedAt: { type: 'date' },
    updatedAt: { type: 'date' },
    showcaseUntil: { type: 'date' },
    topUntil: { type: 'date' },
    urgentUntil: { type: 'date' },
    boldUntil: { type: 'date' },
    frameUntil: { type: 'date' },
    storeSlug: { type: 'keyword', index: false, doc_values: false },
    storeName: { type: 'keyword', index: false, doc_values: false },
    storeUntil: { type: 'date' },
  },
};
