import { decodeId } from '@argus/types';
import { cache } from 'react';
import { PUBLIC_ID } from '../lib/orders';
import { reviewsQuery, type OrderReview, type SellerReviewPage } from '../lib/reviews';
import { api } from './api';

/** Puan ve yorum okumaları (Faz 8i, ADR-0061). */

/** Sipariş sayfasının yorum kartı; yorumun mümkün olmadığı (açık) siparişte çağrılmaz. */
export const loadOrderReview = cache(async (orderId: string): Promise<OrderReview | null> => {
  if (!PUBLIC_ID.test(orderId)) return null;
  const result = await api<OrderReview>(`/v1/orders/${orderId}/review`);
  return result.ok ? result.data : null;
});

/** Satıcının herkese açık yorumları (profil ve mağaza sayfası). */
export const loadSellerReviews = cache(
  async (
    sellerId: string,
    rating: number | undefined,
    cursor: string | undefined,
  ): Promise<SellerReviewPage | null> => {
    if (!decodeId(sellerId)) return null;
    const result = await api<SellerReviewPage>(
      `/v1/users/${sellerId}/reviews${reviewsQuery(rating, cursor)}`,
      { auth: false },
    );
    return result.ok ? result.data : null;
  },
);
