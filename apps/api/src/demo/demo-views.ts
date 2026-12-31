import type { Database } from '../infra/database-router.js';
import { levelOf } from './demo-content.js';
import { inChunks } from './in-chunks.js';

const DAY = 86_400_000;
/** Satış özetinin en uzun dönemi. */
const MAX_DAYS = 90;

export interface ViewRow {
  readonly listingId: string;
  readonly day: Date;
  readonly views: number;
}

/**
 * Örnek ilanların günlük görüntülenmesi (Satış özeti): yayımlandığı gün en çok, sonra azalır,
 * hafta sonu artar. İlan ve güne bağlıdır, her çalıştırmada aynıdır. Bugün yazılmaz: onu saatlik
 * özet kendisi doldurur.
 */
export function demoViews(
  listings: readonly { readonly id: string; readonly publishedAt: Date }[],
  now: Date,
): ViewRow[] {
  const today = Math.floor(now.getTime() / DAY);
  return listings.flatMap(({ id, publishedAt }) => {
    const first = Math.floor(publishedAt.getTime() / DAY);
    const popularity = 5 + 70 * levelOf(id) ** 2;
    const rows: ViewRow[] = [];
    for (let at = Math.max(first, today - MAX_DAYS); at < today; at += 1) {
      const day = new Date(at * DAY);
      const fresh = 0.3 + 0.7 * Math.exp(-(at - first) / 5);
      const weekend = [0, 6].includes(day.getUTCDay()) ? 1.3 : 1;
      const noise = 0.7 + 0.6 * levelOf(`${id}:${at}`);
      const views = Math.round(popularity * fresh * weekend * noise);
      if (views > 0) rows.push({ listingId: id, day, views });
    }
    return rows;
  });
}

/** Eklenen günlük kayıt sayısını döner; gerçek ziyaretlerin yazdığı günler değişmez. */
export async function writeDemoViews(
  db: Pick<Database, 'listingViewDay'>,
  rows: readonly ViewRow[],
): Promise<number> {
  let added = 0;
  await inChunks(rows, 5_000, async (data) => {
    added += (await db.listingViewDay.createMany({ data, skipDuplicates: true })).count;
  });
  return added;
}
