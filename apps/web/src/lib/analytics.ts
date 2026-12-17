const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Görüntüleme bildirimi gövdesi (ADR-0063): yalnızca ilan kimliği; geçersizse `null`. */
export function viewedListing(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null;
  const keys = Object.keys(body);
  const id = (body as { listingId?: unknown }).listingId;
  return keys.length === 1 && typeof id === 'string' && UUID.test(id) ? id : null;
}
