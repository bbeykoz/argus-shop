/**
 * Mağaza adresi: küçük Latin harf, rakam ve tire; 3–40 karakter, tireyle başlayıp bitmez, art
 * arda tire yok. API ayrıca ayrılmış kelimeleri reddeder.
 */
export const STORE_SLUG = /^[a-z0-9](?:[a-z0-9]|-(?!-)){1,38}[a-z0-9]$/;

export const isStoreSlug = (value: unknown): value is string =>
  typeof value === 'string' && STORE_SLUG.test(value);
