import { EDITABLE_STATUSES, type ListingStatus } from '@argus/types';

/** İlanlarım listesindeki işlemler (API durum makinesiyle aynı kurallar, ADR-0012). */
export type ListingAction =
  'edit' | 'publish' | 'renew' | 'deactivate' | 'activate' | 'sold' | 'delete';

const DAY_MS = 86_400_000;

export interface RenewRules {
  readonly renewWindowDays: number;
  readonly expiredRenewDays: number;
}

/** Yenileme: yayında bitişe `renewWindowDays` kala, süresi dolmuşsa en geç `expiredRenewDays` sonra. */
export function canRenew(
  status: ListingStatus,
  expiresAt: string | null,
  rules: RenewRules,
  now: Date,
): boolean {
  if (status !== 'ACTIVE' && status !== 'EXPIRED') return false;
  if (!expiresAt) return true;
  const left = new Date(expiresAt).getTime() - now.getTime();
  return status === 'ACTIVE'
    ? left <= rules.renewWindowDays * DAY_MS
    : -left <= rules.expiredRenewDays * DAY_MS;
}

export function listingActions(
  item: { readonly status: ListingStatus; readonly expiresAt: string | null },
  rules: RenewRules,
  now: Date,
): ListingAction[] {
  const { status, expiresAt } = item;
  const actions: ListingAction[] = [];
  if (EDITABLE_STATUSES.includes(status)) actions.push('edit');
  const renew = canRenew(status, expiresAt, rules, now);
  // Süresi uzun önce dolmuş ilan yenilenemez; yeniden yayınlanır (moderasyondan geçer).
  if (status === 'DRAFT' || status === 'REJECTED' || (status === 'EXPIRED' && !renew)) {
    actions.push('publish');
  }
  if (renew) actions.push('renew');
  if (status === 'ACTIVE') actions.push('deactivate');
  if (status === 'PASSIVE' && expiresAt && new Date(expiresAt) > now) actions.push('activate');
  if (status === 'ACTIVE' || status === 'PASSIVE') actions.push('sold');
  if (status === 'DRAFT') actions.push('delete');
  return actions;
}
