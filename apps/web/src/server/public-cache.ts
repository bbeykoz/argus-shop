import { api, forwardHeaders, type ApiResult } from './api';

/**
 * Herkese açık, neredeyse hiç değişmeyen okumaların süreç içi önbelleği (ADR-0077): il, ilçe ve
 * mahalle listeleri. Anahtar market + dil + yol; yalnızca başarılı yanıt tutulur. Katalog burada
 * tutulmaz: API ağacı kendi belleğinde tutar ve panel değişikliğinde hemen yeniler.
 * Next'in fetch önbelleği istek başlıklarını (IP, tarayıcı) anahtara kattığı için burada işe
 * yaramaz. Her sunucu örneğinin kendi kopyası vardır.
 */

const MAX_ENTRIES = 1000;

interface Entry {
  readonly expires: number;
  readonly value: unknown;
}

const store = new Map<string, Entry>();

export async function cachedPublic<T>(path: string, ttlSeconds: number): Promise<ApiResult<T>> {
  const headers = await forwardHeaders();
  const key = `${headers['X-Argus-Market']}|${headers['X-Argus-Locale']}|${path}`;
  const hit = readCache<T>(key);
  if (hit) return { ok: true, status: 200, data: hit.value };
  const result = await api<T>(path, { auth: false });
  if (result.ok) writeCache(key, result.data, ttlSeconds);
  return result;
}

/** Aynı önbellek, sayfa dışındaki okumalar için (rota işleyicisi); anahtarı çağıran kurar. */
export function readCache<T>(key: string): { readonly value: T } | null {
  const hit = store.get(key);
  return hit && hit.expires > Date.now() ? { value: hit.value as T } : null;
}

export function writeCache(key: string, value: unknown, ttlSeconds: number): void {
  store.delete(key);
  // En eski kayıt çıkar (Map ekleme sırasını korur).
  if (store.size >= MAX_ENTRIES) store.delete(store.keys().next().value as string);
  store.set(key, { expires: Date.now() + ttlSeconds * 1000, value });
}

/** Testler için. */
export function clearPublicCache(): void {
  store.clear();
}

/**
 * Süreler (saniye). `places`: API'nin `Cache-Control` profiliyle aynı. `discovery`: ana sayfa ve
 * dünya sayfasının sayım, kapak, popüler ve son eklenen okumaları (giydirme a). Her görüntülemede
 * ~10 arama isteği API hız sınırına takılmasın; yeni ilan en geç bu süre sonra görünür. `options`:
 * bir markanın serileri, bir serinin modelleri; panelden değişen liste en geç bu süre sonra görünür.
 * `searchStart`: boş arama kutusunun önerileri.
 */
export const PUBLIC_TTL = { places: 3600, discovery: 30, options: 60, searchStart: 120 } as const;
