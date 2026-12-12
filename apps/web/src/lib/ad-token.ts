/** Reklam jetonu biçimi (API `ad-token.ts`): `gövde.imza`, ikisi de base64url. */
const AD_TOKEN = /^[A-Za-z0-9_-]{10,400}\.[A-Za-z0-9_-]{20,100}$/;

export function isAdToken(value: unknown): value is string {
  return typeof value === 'string' && AD_TOKEN.test(value);
}

export const MAX_IMPRESSION_TOKENS = 10;

/** Gösterim gövdesi: en çok 10 geçerli jeton, tekrarsız; geçersizse `null`. */
export function impressionTokens(body: unknown): string[] | null {
  if (typeof body !== 'object' || body === null) return null;
  const tokens = (body as { tokens?: unknown }).tokens;
  if (!Array.isArray(tokens) || tokens.length === 0 || tokens.length > MAX_IMPRESSION_TOKENS) {
    return null;
  }
  return tokens.every(isAdToken) ? [...new Set(tokens)] : null;
}

/** Yönlendirilecek hedef: yalnızca https (API zaten denetler; ikinci kat). */
export function safeTarget(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password ? url : null;
  } catch {
    return null;
  }
}
