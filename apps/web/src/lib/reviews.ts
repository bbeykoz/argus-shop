import type { Locale } from '@argus/types';

/** Puan ve yorumlar (Faz 8i, ADR-0061): API görünümleri ve gösterim yardımcıları. */

export type ReviewStatus = 'PUBLISHED' | 'PENDING' | 'HIDDEN';

/** Alıcının yoruma eklediği fotoğraf (ADR-0137). */
export interface ReviewPhoto {
  readonly id: string;
  /** 320 piksel. */
  readonly thumb: string;
  /** 1600 piksel. */
  readonly full: string;
  readonly width: number;
  readonly height: number;
}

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
  readonly photos: readonly ReviewPhoto[];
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
  readonly photos: readonly ReviewPhoto[];
}

/** `GET /v1/users/:id/reviews`. */
export interface SellerReviewPage {
  readonly stats: ReviewStats;
  readonly items: readonly PublicReview[];
  /** Alıcıların son fotoğrafları (yalnızca ilk sayfada dolu). */
  readonly gallery: readonly ReviewPhoto[];
  /** Fotoğraflı yorum sayısı. */
  readonly photoCount: number;
  /** Sorguda ilan varsa o ilanın puanı. */
  readonly product: { readonly average: number | null; readonly count: number } | null;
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

/** Sorgudaki "Fotoğraflı" süzgeci (`photos=1`). */
export const photosFilter = (value: unknown): boolean => value === '1';

export interface ReviewFilter {
  readonly rating?: number | undefined;
  /** Yalnızca fotoğraflı yorumlar. */
  readonly photos?: boolean | undefined;
  /** Yalnızca bu ilanın alıcıları. */
  readonly listing?: string | undefined;
}

/** API sorgusu: süzgeçler ve imleç. */
export function reviewsQuery(
  { rating, photos, listing }: ReviewFilter,
  cursor: string | undefined,
): string {
  const params = new URLSearchParams();
  if (rating) params.set('rating', String(rating));
  if (photos) params.set('photos', 'true');
  if (listing) params.set('listing', listing);
  if (isReviewId(cursor)) params.set('cursor', cursor);
  const query = params.toString();
  return query ? `?${query}` : '';
}
