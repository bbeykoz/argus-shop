import type { ReviewsConfig, TrustWeights } from '@argus/config';
import type { Fulfillment, OrderStatus, ReviewStatus } from '../generated/prisma/client.js';
import { SELLER_FAULT_EVENTS } from '../users/store-stats.service.js';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

/**
 * Yorum hakkı (Faz 8i, ADR-0061). Alıcı satıcıyı şu siparişlerde puanlar:
 * - Tamamlanan sipariş. Alıcının kaporadan vazgeçmesi (`depositForfeited`) hariç: satış alıcı
 *   yüzünden olmadı.
 * - Ödemeden sonra satıcı kaynaklı iadeyle kapanan sipariş (mağaza başarı oranındaki
 *   `SELLER_FAULT_EVENTS`; alıcı iptali yalnızca süre geçtikten sonra mümkün olduğundan elden
 *   teslim dışında satıcı kaynaklı sayılır). Alıcının süresi içinde vazgeçmesi hak doğurmaz.
 */
export interface ReviewableOrder {
  readonly status: OrderStatus;
  readonly fulfillment: Fulfillment;
  readonly paidAt: Date | null;
  readonly completedAt: Date | null;
  readonly cancelledAt: Date | null;
}

const SELLER_FAULT = new Set<string>(SELLER_FAULT_EVENTS);

/** Yorumun yazılabildiği son an; hak yoksa null. `events`: siparişin olay adları. */
export function reviewDeadline(
  order: ReviewableOrder,
  events: readonly string[],
  windowDays: number,
): Date | null {
  let closedAt: Date | null = null;
  if (order.status === 'COMPLETED') {
    if (events.includes('depositForfeited')) return null;
    closedAt = order.completedAt;
  } else if (order.status === 'REFUNDED' && order.paidAt !== null) {
    const sellerFault = events.some(
      (event) =>
        SELLER_FAULT.has(event) || (event === 'cancelledByBuyer' && order.fulfillment !== 'PICKUP'),
    );
    if (!sellerFault) return null;
    closedAt = order.cancelledAt;
  }
  return closedAt ? new Date(closedAt.getTime() + windowDays * DAY_MS) : null;
}

/** Alıcının yorumu düzenleyebildiği son an: yazıldıktan `editHours` saat, yanıt yoksa. */
export function editableUntil(
  review: {
    readonly createdAt: Date;
    readonly reply: string | null;
    readonly status: ReviewStatus;
  },
  editHours: number,
  now: Date,
): Date | null {
  if (review.reply !== null || review.status === 'HIDDEN') return null;
  const until = new Date(review.createdAt.getTime() + editHours * HOUR_MS);
  return until > now ? until : null;
}

export interface ReviewStats {
  /** Bir ondalıklı ortalama; `minCount` altında null. */
  readonly average: number | null;
  readonly count: number;
  /** 1'den 5'e yıldız başına yorum sayısı. */
  readonly distribution: readonly [number, number, number, number, number];
}

/** Yıldız başına sayımlardan istatistik (yalnızca yayındaki yorumlar). */
export function reviewStats(
  rows: readonly { readonly rating: number; readonly count: number }[],
  rules: Pick<ReviewsConfig, 'minCount'>,
): ReviewStats {
  const distribution: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  for (const row of rows) {
    if (row.rating >= 1 && row.rating <= 5) {
      distribution[row.rating - 1] = distribution[row.rating - 1]! + row.count;
    }
  }
  const count = distribution.reduce((sum, n) => sum + n, 0);
  const total = distribution.reduce((sum, n, i) => sum + n * (i + 1), 0);
  return {
    average: count >= rules.minCount ? Math.round((total / count) * 10) / 10 : null,
    count,
    distribution,
  };
}

/**
 * Güven puanından düşülecek ceza: yeterli yorumla ortalama 4'ün altındaysa
 * `ratingPenaltyMax × (4 − ortalama) / 3` (1 yıldızda tamamı). İyi puan ek puan vermez:
 * doğrulama ağırlıklarının toplamı zaten 100.
 */
export function ratingPenalty(
  stats: Pick<ReviewStats, 'average'> | null,
  weights: Pick<TrustWeights, 'ratingPenaltyMax'>,
): number {
  if (!stats || stats.average === null || stats.average >= 4) return 0;
  return Math.round((weights.ratingPenaltyMax * (4 - stats.average)) / 3);
}

/**
 * Yorum yazanın görünen adı maskelenir ("Ayşe Yılmaz" → "A*** Y***"): satın alınan ürün
 * herkese açık listede görünür, alıcı tanınmasın.
 */
export function maskName(name: string): string {
  const parts = name.trim().split(/\s+/u).filter(Boolean);
  if (parts.length === 0) return '***';
  return parts
    .slice(0, 2)
    .map((part) => `${[...part][0]!.toLocaleUpperCase()}***`)
    .join(' ');
}
