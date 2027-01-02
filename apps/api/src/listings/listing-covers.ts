import type { Database } from '../infra/database-router.js';
import type { StorageService } from '../storage/storage.service.js';
import { variantKey } from './listing-photos.js';

/** İlanların kapak küçük resmi (320 px): ilk sıradaki hazır fotoğraf. Fotoğrafsız ilan yoktur. */
export async function listingCovers(
  db: Pick<Database, 'listingPhoto'>,
  storage: Pick<StorageService, 'publicUrl'>,
  ids: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const covers = new Map<string, string>();
  if (ids.length === 0) return covers;
  const rows = await db.listingPhoto.findMany({
    where: { listingId: { in: [...new Set(ids)] }, status: 'READY' },
    orderBy: [{ listingId: 'asc' }, { sortOrder: 'asc' }],
    select: { listingId: true, publicKey: true },
  });
  for (const { listingId, publicKey } of rows) {
    if (publicKey && !covers.has(listingId)) {
      covers.set(listingId, storage.publicUrl(variantKey(publicKey, 320)));
    }
  }
  return covers;
}

const thumbUrl = (storage: Pick<StorageService, 'publicUrl'>, publicKey: string) =>
  storage.publicUrl(variantKey(publicKey, 320));

export const colorKey = (listingId: string, color: string): string => `${listingId}|${color}`;

/** Renge bağlanan ilk fotoğraf (ADR-0152); anahtar `colorKey`. */
export async function colorPhotos(
  db: Pick<Database, 'listingPhoto'>,
  storage: Pick<StorageService, 'publicUrl'>,
  ids: readonly string[],
): Promise<ReadonlyMap<string, { readonly id: string; readonly thumb: string }>> {
  const photos = new Map<string, { readonly id: string; readonly thumb: string }>();
  if (ids.length === 0) return photos;
  const rows = await db.listingPhoto.findMany({
    where: { listingId: { in: [...new Set(ids)] }, status: 'READY', color: { not: null } },
    orderBy: [{ listingId: 'asc' }, { sortOrder: 'asc' }],
    select: { id: true, listingId: true, publicKey: true, color: true },
  });
  for (const { id, listingId, publicKey, color } of rows) {
    const key = colorKey(listingId, color!);
    if (publicKey && !photos.has(key)) photos.set(key, { id, thumb: thumbUrl(storage, publicKey) });
  }
  return photos;
}

/** İlanın hazır fotoğraflarının küçükleri ve renkleri, galeri sırasıyla. */
export async function listingThumbs(
  db: Pick<Database, 'listingPhoto'>,
  storage: Pick<StorageService, 'publicUrl'>,
  listingId: string,
) {
  const rows = await db.listingPhoto.findMany({
    where: { listingId, status: 'READY' },
    orderBy: { sortOrder: 'asc' },
    select: { id: true, publicKey: true, color: true },
  });
  return rows.flatMap(({ id, publicKey, color }) =>
    publicKey ? [{ id, thumb: thumbUrl(storage, publicKey), color }] : [],
  );
}
