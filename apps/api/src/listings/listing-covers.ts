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
