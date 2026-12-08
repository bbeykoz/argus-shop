import type { TokenPair } from './session-cookies.js';

const DEDUPE_MS = 10_000;
/** `invalid`: token geçersiz (oturumu kapat). `unavailable`: API'ye ulaşılamadı (çerezleri koru). */
export type RefreshResult = TokenPair | 'invalid' | 'unavailable';

const inFlight = new Map<string, { promise: Promise<RefreshResult>; at: number }>();

export interface RefreshContext {
  readonly apiUrl: string;
  readonly headers: Record<string, string>;
  readonly fetchImpl?: typeof fetch;
  readonly now?: () => number;
}

/**
 * Yenileme tokenını API'de çevirir. Aynı token için eşzamanlı istekler (iki sekme, paralel
 * istekler) tek API çağrısını paylaşır; böylece API'nin "kullanılmış token tekrar geldi"
 * tespiti oturumu kapatmaz. Tek web süreci içinde geçerlidir (çok örnekte bkz. ADR-0009).
 */
export function refreshTokens(
  refreshToken: string,
  context: RefreshContext,
): Promise<RefreshResult> {
  const now = context.now?.() ?? Date.now();
  for (const [key, entry] of inFlight) {
    if (now - entry.at > DEDUPE_MS) inFlight.delete(key);
  }
  const existing = inFlight.get(refreshToken);
  if (existing) return existing.promise;

  const fetchImpl = context.fetchImpl ?? fetch;
  const promise = fetchImpl(`${context.apiUrl}/v1/auth/refresh`, {
    method: 'POST',
    headers: { ...context.headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
    cache: 'no-store',
  })
    .then(async (res): Promise<RefreshResult> => {
      if (res.ok) return (await res.json()) as TokenPair;
      return res.status === 400 || res.status === 401 ? 'invalid' : 'unavailable';
    })
    .catch((): RefreshResult => 'unavailable');
  inFlight.set(refreshToken, { promise, at: now });
  return promise;
}

/** Testler için. */
export function _resetRefreshCache(): void {
  inFlight.clear();
}
