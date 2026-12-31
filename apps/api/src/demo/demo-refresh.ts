import { isDeepStrictEqual } from 'node:util';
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
 * olmayan eski mağaza ürününe bedenleri eklenir (ADR-0138). Kodları yüklü dijital ilanlar değişmez. Yenilenen ilan sayısını döner.
 */
export async function refreshDemoListings(
  db: Database,
  listings: readonly Wanted[],
): Promise<number> {
  const physical = listings.filter((listing) => !listing.delivery.includes('DIGITAL'));
  let refreshed = 0;
  await inChunks(physical, 200, async (chunk) => {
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
      const same =
        row.title === next.title &&
        row.description === next.description &&
        isDeepStrictEqual(row.attributes, { ...next.attributes });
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
            attributes: next.attributes as Prisma.InputJsonObject,
            ...(priced && { priceMinor: next.priceMinor, placeId: next.placeId }),
          },
        }),
      );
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
