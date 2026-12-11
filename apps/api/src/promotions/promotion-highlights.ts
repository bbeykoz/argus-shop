import type { Database } from '../infra/database-router.js';
import { highlightsAt, latestEnds, NO_HIGHLIGHTS, type CardHighlights } from './promotion-plan.js';

/**
 * Veritabanından okunan ilan kartlarının doping görünümü (liste, favoriler, benzer ilanlar).
 * Arama kartları aynı bilgiyi dizindeki bitiş tarihlerinden alır (ADR-0056).
 */
export async function cardHighlights(
  db: Database,
  listingIds: readonly string[],
  now = new Date(),
): Promise<Map<string, CardHighlights>> {
  const result = new Map<string, CardHighlights>();
  if (listingIds.length === 0) return result;
  const rows = await db.listingPromotion.findMany({
    where: {
      listingId: { in: [...listingIds] },
      kind: { in: ['URGENT', 'BOLD', 'FRAME'] },
      endsAt: { gt: now },
    },
    select: { listingId: true, kind: true, endsAt: true },
  });
  for (const id of new Set(rows.map((r) => r.listingId))) {
    const ends = latestEnds(
      rows.filter((r) => r.listingId === id),
      now,
    );
    result.set(
      id,
      highlightsAt(
        {
          urgent: ends.get('URGENT') ?? null,
          bold: ends.get('BOLD') ?? null,
          frame: ends.get('FRAME') ?? null,
        },
        now,
      ),
    );
  }
  return result;
}

export { NO_HIGHLIGHTS };
