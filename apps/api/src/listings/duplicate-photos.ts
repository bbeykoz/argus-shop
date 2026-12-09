import type { Market } from '@argus/types';
import { Injectable } from '@nestjs/common';
import { DatabaseRouter } from '../infra/database-router.js';

/** İki fotoğraf algısal özetinin (dHash, 64 bit) en fazla bu kadar biti farklıysa kopya sayılır. */
export const DUPLICATE_MAX_DISTANCE = 4;
/** Düz renkli, neredeyse boş görsellerin özeti birbirine benzer: karşılaştırılmaz. */
const MIN_BITS = 8;
const MAX_RESULTS = 5;

/** Özetteki 1 bitlerinin sayısı. */
export function popcount(hex: string): number {
  let count = 0;
  for (const char of hex) {
    let nibble = Number.parseInt(char, 16);
    while (nibble) {
      count += nibble & 1;
      nibble >>= 1;
    }
  }
  return count;
}

/** Özet karşılaştırmaya değer mi (düz renk veya bozuk değil). */
export const comparableHash = (hash: string | null): hash is string =>
  hash !== null &&
  /^[0-9a-f]{16}$/.test(hash) &&
  popcount(hash) >= MIN_BITS &&
  popcount(hash) <= 64 - MIN_BITS;

/**
 * Başka satıcıların ilanlarında aynı (veya çok benzer) fotoğraf (ADR-0014). Fotoğraf hırsızlığı
 * kopya ilan dolandırıcılığının en yaygın yoludur. Satıcının kendi ilanları sayılmaz (aynı ürünü
 * yeniden ilana koyabilir). Taslak ve reddedilmiş ilanlar karşılaştırılmaz.
 *
 * Sorgu bütün hazır fotoğrafları tarar (Hamming uzaklığı dizinlenemez). Büyük hacimde özet
 * parçalarına göre aday seçimi gerekir (teknik borç, Faz 3).
 */
@Injectable()
export class DuplicatePhotoFinder {
  constructor(private readonly databases: DatabaseRouter) {}

  /** Kopyanın bulunduğu diğer ilanlar. */
  async find(
    market: Market,
    photo: { readonly id: string; readonly dHash: string | null },
    sellerId: string,
  ): Promise<string[]> {
    if (!comparableHash(photo.dHash)) return [];
    const rows = await this.databases.db(market).$queryRaw<{ listingId: string }[]>`
      SELECT DISTINCT p."listingId" AS "listingId"
      FROM "ListingPhoto" p
      JOIN "Listing" l ON l."id" = p."listingId"
      WHERE p."status" = 'READY'
        AND p."dHash" IS NOT NULL
        AND p."id" <> ${photo.id}::uuid
        AND l."sellerId" <> ${sellerId}::uuid
        AND l."status" IN ('PENDING_REVIEW', 'ACTIVE', 'RESERVED', 'PASSIVE', 'SOLD', 'EXPIRED')
        AND bit_count(('x' || p."dHash")::bit(64) # ('x' || ${photo.dHash})::bit(64))
          <= ${DUPLICATE_MAX_DISTANCE}
      LIMIT ${MAX_RESULTS}`;
    return rows.map((row) => row.listingId);
  }
}
