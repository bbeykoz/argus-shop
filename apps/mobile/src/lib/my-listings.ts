import { getMarketConfig } from '@argus/config';
import {
  allowedListingActions,
  LISTING_STATUSES,
  listingActions,
  type ListingAction,
  type ListingStatus,
  type Market,
} from '@argus/types';
import type { MyListing, MyListingCounts } from './api/listing-types';

/**
 * İlanlarım kuralları (ADR-0092). İşlemler web ve API ile aynı ortak kuraldan gelir
 * (`listingActions`, `allowedListingActions`); süre kuralları market yapılandırmasındadır.
 */
export function myListingActions(
  item: Pick<MyListing, 'status' | 'expiresAt'>,
  market: Market,
  accountStatus: string | null | undefined,
  now: Date,
): readonly ListingAction[] {
  return allowedListingActions(
    accountStatus,
    listingActions(item, getMarketConfig(market).listing, now),
  );
}

/**
 * İşlemin nerede yapılacağı: taslak ve reddedilen ilan uygulamada hızlı ilan formunda açılır
 * (`sell`), yayındaki ilanın düzenlemesi sitede (`site`), geri kalanı tek istekle (`request`).
 */
export type ActionTarget = 'sell' | 'site' | 'request' | 'confirmDelete';

export function actionTarget(action: ListingAction, status: ListingStatus): ActionTarget {
  const draftLike = status === 'DRAFT' || status === 'REJECTED';
  if (action === 'edit') return draftLike ? 'sell' : 'site';
  if (action === 'publish' && draftLike) return 'sell';
  if (action === 'delete') return 'confirmDelete';
  return 'request';
}

/** Sekmeler: "Tümü" (`null`) ve ilanı olan durumlar, sabit sırayla. */
export function statusTabs(counts: MyListingCounts | null): (ListingStatus | null)[] {
  return [null, ...LISTING_STATUSES.filter((status) => (counts?.[status] ?? 0) > 0)];
}

export function totalCount(counts: MyListingCounts | null): number {
  return Object.values(counts ?? {}).reduce((sum, count) => sum + (count ?? 0), 0);
}

/** İşlemin isteği; `request` dışındaki işlemlerde null. */
export function actionRequest(
  id: string,
  action: ListingAction,
): { readonly path: string; readonly method: 'POST' | 'DELETE' } | null {
  const base = `/v1/me/listings/${encodeURIComponent(id)}`;
  if (action === 'delete') return { path: base, method: 'DELETE' };
  if (action === 'edit') return null;
  return { path: `${base}/${action}`, method: 'POST' };
}
