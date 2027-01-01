const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Görüntüleme bildirimi gövdesi (ADR-0063): yalnızca ilan kimliği; geçersizse `null`. */
export function viewedListing(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null;
  const keys = Object.keys(body);
  const id = (body as { listingId?: unknown }).listingId;
  return keys.length === 1 && typeof id === 'string' && UUID.test(id) ? id : null;
}

/** Arama bildirimi gövdesi (ADR-0146): yalnızca aranan metin; geçersizse `null`. */
export function searchedQuery(body: unknown): { readonly q: string } | null {
  if (typeof body !== 'object' || body === null) return null;
  const q = (body as { q?: unknown }).q;
  if (Object.keys(body).length !== 1 || typeof q !== 'string') return null;
  const text = q.trim();
  return text.length > 0 && text.length <= 200 ? { q: text } : null;
}
