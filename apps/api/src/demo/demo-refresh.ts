import { isDeepStrictEqual } from 'node:util';
import { SKIN_EXTERIOR } from '@argus/config';
import type { Prisma } from '../generated/prisma/client.js';
import type { Database } from '../infra/database-router.js';
import { demoVariantRows, type DemoListing } from './demo-listings.js';
import { inChunks } from './in-chunks.js';

type Wanted = Pick<
  DemoListing,
  | 'id'
  | 'title'
  | 'description'
  | 'attributes'
  | 'priceMinor'
  | 'placeId'
  | 'delivery'
  | 'stock'
  | 'variants'
>;

/**
 * Önceki sürümün örnek ilanlarını bugünkü üreticiye uydurur: başlık, açıklama ve özellikler
 * fotoğraftaki ürünle aynı olur. Açıklaması artık kendi başlığıyla başlamayan ilanı biri elle
 * düzenlemiştir, ona dokunulmaz. Fiyat geçmişi olan ilanın fiyatı ve yeri kalır. Bedeni
 * olmayan eski mağaza ürününe bedenleri eklenir (ADR-0138). Dijital ilanlardan yalnızca skinler
 * yenilenir (ADR-0150): fotoğrafı kalkar, yüklü kodları olabileceği için teslim türü değişmez.
 * Yenilenen ilan sayısını döner.
 */
export async function refreshDemoListings(
  db: Database,
  listings: readonly Wanted[],
): Promise<number> {
  const isSkin = (listing: Wanted) => SKIN_EXTERIOR in listing.attributes;
  const renewable = listings.filter(
    (listing) => !listing.delivery.includes('DIGITAL') || isSkin(listing),
  );
  let refreshed = 0;
  await inChunks(renewable, 200, async (chunk) => {
    const wanted = new Map(chunk.map((listing) => [listing.id, listing]));
    const rows = await db.listing.findMany({
      where: { id: { in: [...wanted.keys()] }, status: 'ACTIVE' },
      select: {
        id: true,
        title: true,
        description: true,
        attributes: true,
        priceMinor: true,
        hasVariants: true,
        _count: { select: { priceChanges: true } },
      },
    });
    const updates: Prisma.PrismaPromise<unknown>[] = [];
    for (const row of rows) {
      const next = wanted.get(row.id)!;
      const { deliveryType } = row.attributes as { deliveryType?: string };
      const attributes = isSkin(next) ? { ...next.attributes, deliveryType } : next.attributes;
      const same =
        row.title === next.title &&
        row.description === next.description &&
        isDeepStrictEqual(row.attributes, { ...attributes });
      if (!row.description.startsWith(`${row.title}\n`)) continue;
      if (!row.hasVariants && next.variants.length > 0) {
        updates.push(
          db.listing.update({
            where: { id: row.id },
            data: { hasVariants: true, stock: next.stock },
          }),
          db.listingVariant.createMany({ data: demoVariantRows(next) }),
        );
      }
      if (same) continue;
      const priced = row._count.priceChanges === 0;
      refreshed += 1;
      updates.push(
        db.listing.update({
          where: { id: row.id },
          data: {
            title: next.title,
            description: next.description,
            attributes: attributes as Prisma.InputJsonObject,
            ...(priced && { priceMinor: next.priceMinor, placeId: next.placeId }),
          },
        }),
      );
      if (isSkin(next)) {
        updates.push(db.listingPhoto.deleteMany({ where: { listingId: row.id } }));
      }
      // Favorideki eski fiyat kalırsa ilan "fiyatı düştü" ya da "arttı" diye görünür.
      if (priced && row.priceMinor !== next.priceMinor) {
        updates.push(
          db.favorite.updateMany({
            where: { listingId: row.id },
            data: { priceAtSave: next.priceMinor, notifiedPriceMinor: null },
          }),
        );
      }
    }
    if (updates.length > 0) await db.$transaction(updates);
  });
  return refreshed;
}
