import { listingIdFromParam } from '@argus/types';

/**
 * Girişsiz yasa dışı içerik bildirimi (DSA md. 16, Faz 7h). Kullanıcı ilan adresini yapıştırır
 * veya ilan sayfasından gelir; ilan kimliği adresin son parçasından (`slug-kimlik`) okunur.
 */
export function listingIdFromInput(input: string): string | undefined {
  const value = input.trim();
  if (!value) return undefined;
  let path = value;
  try {
    path = new URL(value).pathname;
  } catch {
    // Adres değil: kimlik veya yol parçası olabilir.
  }
  const last = path.split(/[?#]/)[0]?.split('/').filter(Boolean).pop() ?? '';
  return listingIdFromParam(decodeURIComponent(last));
}

/** Çocuk güvenliği bildiriminde ad isteğe bağlı (DSA md. 16/2-c). */
export const nameRequired = (reason: string): boolean => reason !== 'CHILD_SAFETY';
