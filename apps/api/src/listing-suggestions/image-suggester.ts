import type { Locale, Market } from '@argus/types';

/** Öneri için gönderilen fotoğraf (özel depoda, kısa süreli). */
export interface SuggestionImage {
  readonly contentType: string;
  readonly size: number;
  /** Dosyanın baytları (sağlayıcı baytla çalışıyorsa). */
  read(): Promise<Uint8Array>;
  /** Süreli, imzalı indirme adresi (sağlayıcı adresle çalışıyorsa). */
  url(): Promise<string>;
}

export interface ImageSuggestion {
  /** Önerilen kategoriler (en olası önce); servis yaprak ve markette görünür olanları bırakır. */
  readonly categoryIds: readonly string[];
  /** Önerilen başlık; sağlayıcı önermezse boş. */
  readonly title: string | null;
}

/**
 * Fotoğraftan kategori ve başlık önerisi (Faz 9, isteğe bağlı yapay zekâ özelliği). Gerçek
 * sağlayıcı şirket sözleşmesiyle bağlanacak; yeni sağlayıcı bu sınıfı genişletir ve
 * `IMAGE_SUGGESTER` ile seçilir. Sağlayıcı fotoğrafı saklamamalıdır (sözleşme şartı).
 */
export abstract class ImageSuggester {
  abstract suggest(
    market: Market,
    locale: Locale,
    image: SuggestionImage,
    limit: number,
  ): Promise<ImageSuggestion>;
}
