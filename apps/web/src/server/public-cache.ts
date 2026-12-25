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
  const now = Date.now();
  const hit = store.get(key);
  if (hit && hit.expires > now) return { ok: true, status: 200, data: hit.value as T };
  const result = await api<T>(path, { auth: false });
  if (result.ok) {
    store.delete(key);
    // En eski kayıt çıkar (Map ekleme sırasını korur).
    if (store.size >= MAX_ENTRIES) store.delete(store.keys().next().value as string);
    store.set(key, { expires: now + ttlSeconds * 1000, value: result.data });
  }
  return result;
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
 */
export const PUBLIC_TTL = { places: 3600, discovery: 30, options: 60 } as const;
