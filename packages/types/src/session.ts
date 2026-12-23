/**
 * `/v1/me` yanıtının oturum için anlamı. 401 ve 403 oturumun gerçekten bittiğini gösterir
 * (yenileme başarısız, hesap kapalı). 429, 503 ve diğer hatalar geçicidir: oturum hâlâ
 * geçerli olabilir, kullanıcı giriş sayfasına gönderilmez (T3-2).
 */
export type SessionState<U> =
  | { readonly kind: 'user'; readonly user: U }
  | { readonly kind: 'signed-out' }
  | { readonly kind: 'unavailable'; readonly status: number };

const SIGNED_OUT = new Set([401, 403]);

export function sessionState<U>(
  result:
    | { readonly ok: true; readonly data: U }
    | { readonly ok: false; readonly error: { readonly status: number } },
): SessionState<U> {
  if (result.ok) return { kind: 'user', user: result.data };
  if (SIGNED_OUT.has(result.error.status)) return { kind: 'signed-out' };
  return { kind: 'unavailable', status: result.error.status };
}

/** Oturum bilgisi geçici olarak alınamadı; en yakın hata sayfası "tekrar dene" gösterir. */
export class SessionUnavailableError extends Error {
  constructor(readonly status: number) {
    super(`Oturum bilgisi alınamadı (${status})`);
    this.name = 'SessionUnavailableError';
  }
}
