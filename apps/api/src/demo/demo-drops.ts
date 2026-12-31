import type { Prisma } from '../generated/prisma/client.js';
import type { Database } from '../infra/database-router.js';
import type { DemoListing } from './demo-listings.js';
import { inChunks } from './in-chunks.js';

const DAY = 86_400_000;
/** Düşüşlerin yayıldığı gün: haftanın fırsatları (ADR-0131) hiç boş kalmaz. */
const DAYS = 6;
/** Eski fiyatın en az sürdüğü gün (`stores.priceDrop.minHeldDays`) ve bir gün pay. */
const HELD = 8;

/**
 * Örnek ilanların fiyat düşüşleri: ilk çalıştırmada yazılır, sonrakilerde günü ve oranı yenilenir.
 * İlanın bugünkü fiyatı değişmez. Birden çok fiyat değişikliği olan ilanı biri elle düzenlemiştir,
 * ona dokunulmaz. Düşüşü olan ilan sayısını döner.
 */
export async function writeDemoDrops(
  db: Database,
  listings: readonly Pick<DemoListing, 'id' | 'priceMinor' | 'oldPriceMinor'>[],
  now: Date,
): Promise<number> {
  const dropped = listings.flatMap((listing, i) =>
    listing.oldPriceMinor === null
      ? []
      : [
          {
            id: listing.id,
            /** Eski fiyat, yeni fiyatın bu kadar katı (yüzde). */
            percent: (listing.oldPriceMinor * 100n) / listing.priceMinor,
            at: new Date(now.getTime() - (1 + (i % DAYS)) * DAY),
          },
        ],
  );
  let written = 0;
  await inChunks(dropped, 200, async (chunk) => {
    const wanted = new Map(chunk.map((drop) => [drop.id, drop]));
    const rows = await db.listing.findMany({
      where: { id: { in: [...wanted.keys()] }, status: 'ACTIVE' },
      select: {
        id: true,
        priceMinor: true,
        publishedAt: true,
        priceChanges: { select: { id: true }, take: 2 },
      },
    });
    const writes: Prisma.PrismaPromise<unknown>[] = [];
    for (const { id, priceMinor, publishedAt, priceChanges } of rows) {
      const { percent, at } = wanted.get(id)!;
      if (priceMinor === null || publishedAt === null || priceChanges.length > 1) continue;
      if (at.getTime() - publishedAt.getTime() < HELD * DAY) continue;
      const data = {
        // Tam birime yuvarlanır: "1.249,37 ₺" gibi eski fiyat inandırıcı durmaz.
        oldPriceMinor: ((priceMinor * percent) / 10_000n) * 100n,
        newPriceMinor: priceMinor,
        createdAt: at,
      };
      const [change] = priceChanges;
      writes.push(
        change
          ? db.listingPriceChange.update({ where: { id: change.id }, data })
          : db.listingPriceChange.create({ data: { ...data, listingId: id } }),
      );
    }
    if (writes.length > 0) await db.$transaction(writes);
    written += writes.length;
  });
  return written;
}
