import type { Locale } from '@argus/types';

/** Puan ve yorumlar (Faz 8i, ADR-0061): API görünümleri ve gösterim yardımcıları. */

export type ReviewStatus = 'PUBLISHED' | 'PENDING' | 'HIDDEN';

/** Sipariş sayfasındaki kendi yorumu (alıcı her durumda, satıcı yalnızca yayındakini görür). */
export interface OwnReview {
  readonly id: string;
  readonly rating: number;
  readonly comment: string | null;
  readonly locale: Locale;
  readonly status: ReviewStatus;
  readonly createdAt: string;
  readonly editedAt: string | null;
  readonly reply: string | null;
  readonly repliedAt: string | null;
}

/** `GET /v1/orders/:id/review`. */
export interface OrderReview {
  readonly enabled: boolean;
  readonly role: 'buyer' | 'seller';
  readonly deadline: string | null;
  readonly canWrite: boolean;
  readonly editableUntil: string | null;
  readonly canReply: boolean;
  readonly review: OwnReview | null;
}

export interface ReviewStats {
  /** Bir ondalıklı ortalama; yeterli yorum yoksa null. */
  readonly average: number | null;
  readonly count: number;
  /** 1'den 5'e yıldız başına sayı. */
  readonly distribution: readonly number[];
}

export interface PublicReview {
  readonly id: string;
  readonly rating: number;
  readonly comment: string | null;
  readonly locale: Locale;
  readonly listingTitle: string;
  /** Maskeli ad ("A*** Y***"). */
  readonly author: string;
  readonly createdAt: string;
  readonly edited: boolean;
  readonly reply: string | null;
  readonly repliedAt: string | null;
}

/** `GET /v1/users/:id/reviews`. */
export interface SellerReviewPage {
  readonly stats: ReviewStats;
  readonly items: readonly PublicReview[];
  readonly nextCursor: string | null;
}

export const RATINGS = [1, 2, 3, 4, 5] as const;
export const REPORT_REASONS = [
  'OFFENSIVE',
  'FALSE_CLAIM',
  'PERSONAL_DATA',
  'OFF_PLATFORM',
  'OTHER',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** Yorum kimliği (`tr_<uuid>`); sorgu ve yol ekleme denemelerine karşı. */
const REVIEW_ID = /^[a-z]{2}_[0-9a-f-]{36}$/;
export const isReviewId = (value: unknown): value is string =>
  typeof value === 'string' && REVIEW_ID.test(value);

/** Sorgudaki yıldız süzgeci (1–5), geçersizse undefined. */
export function ratingFilter(value: unknown): number | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  const number = typeof raw === 'string' && /^[1-5]$/.test(raw) ? Number(raw) : undefined;
  return number;
}

/** Dağılım çubuğu yüzdesi (en yakın tam sayı; toplam 0 ise 0). */
export function sharePercent(count: number, total: number): number {
  return total > 0 ? Math.round((count / total) * 100) : 0;
}

/** Yıldız gösterimi: dolu yıldız sayısı (ortalama yarımsız yuvarlanır, 0–5). */
export function filledStars(rating: number): number {
  return Math.max(0, Math.min(5, Math.round(rating)));
}

/** API sorgusu: yıldız süzgeci ve imleç. */
export function reviewsQuery(rating: number | undefined, cursor: string | undefined): string {
  const params = new URLSearchParams();
  if (rating) params.set('rating', String(rating));
  if (isReviewId(cursor)) params.set('cursor', cursor);
  const query = params.toString();
  return query ? `?${query}` : '';
}
