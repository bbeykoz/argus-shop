import { getMarketConfig, viewingDays, zonedTime } from '@argus/config';
import type { Market } from '@argus/types';
import { stableId } from '../catalog/seed/stable-id.js';
import type { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Database } from '../infra/database-router.js';
import type { DemoListing } from './demo-listings.js';
import { inChunks } from './in-chunks.js';

/** Her kaç emlak ilanından birinde gezme saati açık. */
const EVERY = 2;
const HOURS = ['11:00', '11:30', '14:00', '15:30', '17:00', '18:30', '19:00'] as const;
const NOTES: Readonly<Record<Market, string>> = {
  TR: 'Binanın giriş kapısında buluşalım. Zilde "Yönetim" yazıyor, üçüncü kat.',
  BG: 'Среща пред входа на сградата. Трети етаж, звънец „Домоуправител“.',
};

type Source = Pick<DemoListing, 'id' | 'sellerId' | 'categoryKey'>;

/**
 * Örnek ev gezme saatleri (ADR-0149): emlak ilanlarının yarısında önümüzdeki günlerde birkaç saat.
 * Deneme hesabının bir alınmış, kendi ilanında bir verilmiş randevusu vardır.
 */
export function demoViewings(options: {
  readonly market: Market;
  readonly ownerId: string;
  readonly visitorId: string;
  readonly listings: readonly Source[];
  readonly now: Date;
}): Prisma.ViewingSlotCreateManyInput[] {
  const { market, ownerId, visitorId, listings, now } = options;
  const { viewings, timeZone } = getMarketConfig(market);
  const homes = listings.filter((listing) => listing.categoryKey.startsWith('realEstate.'));
  const own = homes.find((listing) => listing.sellerId === ownerId);
  const others = homes.filter((listing, i) => listing.sellerId !== ownerId && i % EVERY === 0);
  const days = viewingDays(now, timeZone, Math.min(9, viewings.daysAhead)).slice(1);
  const slot = (listingId: string, day: string, hour: string, buyerId: string | null = null) => {
    const startsAt = zonedTime(day, hour, timeZone);
    return startsAt
      ? [
          {
            id: stableId(`demo:viewing:${listingId}:${day}:${hour}`),
            listingId,
            startsAt,
            buyerId,
            bookedAt: buyerId ? now : null,
          },
        ]
      : [];
  };
  return [...(own ? [own] : []), ...others].flatMap(({ id, sellerId }, index) =>
    days.flatMap((day, d) =>
      // İlandan ilana değişen günler ve saatler: şeritler birbirinin aynısı görünmesin.
      (d + index) % 3 === 2
        ? []
        : HOURS.filter((_, h) => (h + d + index) % 3 !== 0).flatMap((hour, h) => {
            const taken = h === 0 && d === (index === 0 ? 1 : 2);
            if (taken && sellerId === ownerId) return slot(id, day, hour, visitorId);
            if (taken && id === others[0]?.id) return slot(id, day, hour, ownerId);
            return slot(id, day, hour);
          }),
    ),
  );
}

/** Boş örnek saatleri yeniler; alınmış randevuya dokunmaz. Eklenen saat sayısını döner. */
export async function writeDemoViewings(
  db: Database,
  pii: Pick<PiiCrypto, 'encrypt'>,
  market: Market,
  slots: readonly Prisma.ViewingSlotCreateManyInput[],
): Promise<number> {
  const listingIds = [...new Set(slots.map((slot) => slot.listingId))];
  await db.viewingSlot.deleteMany({ where: { listingId: { in: listingIds }, buyerId: null } });
  // Örnek randevu ilan başına tektir; veri başka gün yenilenince ikincisi eklenmez.
  const booked = new Set(
    (
      await db.viewingSlot.findMany({
        where: { listingId: { in: listingIds }, buyerId: { not: null } },
        select: { listingId: true },
      })
    ).map((row) => row.listingId),
  );
  const wanted = slots.filter((slot) => !slot.buyerId || !booked.has(slot.listingId));
  let added = 0;
  await inChunks(wanted, 1_000, async (chunk) => {
    added += (await db.viewingSlot.createMany({ data: [...chunk], skipDuplicates: true })).count;
  });
  const noteEnc = pii.encrypt(market, NOTES[market]);
  await db.viewingPlan.createMany({
    data: listingIds.map((listingId) => ({ listingId, noteEnc })),
    skipDuplicates: true,
  });
  return added;
}
