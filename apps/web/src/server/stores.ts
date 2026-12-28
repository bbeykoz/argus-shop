import { cookies } from 'next/headers';
import { cache } from 'react';
import { serverEnv } from '../env';
import { actAsCookieName, validActAs } from '../lib/act-as-cookie';
import type {
  FollowedSeller,
  FollowedStore,
  FollowTarget,
  MyStore,
  PublicStore,
  StoreActivityPage,
  StoreMembership,
  StoreTeam,
} from '../lib/stores';
import { followPath, STORE_SLUG } from '../lib/stores';
import type { ListingCard, SearchResult } from '../lib/listing-api';
import { api } from './api';
import { currentUser } from './session';

/** Mağaza sayfasında bir sayfadaki ürün. */
export const STORE_PAGE_SIZE = 24;

/** Mağazam (Faz 8f): vitrin, planlar, abonelikler, kota, kredi, alımlar. */
export async function loadMyStore(): Promise<MyStore | null> {
  const result = await api<MyStore>('/v1/me/store');
  return result.ok ? result.data : null;
}

export async function loadStoreTeam(): Promise<StoreTeam | null> {
  const result = await api<StoreTeam>('/v1/me/store/team');
  return result.ok ? result.data : null;
}

export async function loadStoreActivity(page: number): Promise<StoreActivityPage> {
  const result = await api<StoreActivityPage>(`/v1/me/store/team/activity?page=${page}`);
  return result.ok ? result.data : { items: [], hasMore: false };
}

export const loadMemberships = cache(async (): Promise<readonly StoreMembership[]> => {
  const result = await api<{ items: StoreMembership[] }>('/v1/me/store-memberships');
  return result.ok ? result.data.items : [];
});

/** Herkese açık mağaza sayfası (etkin abonelik yoksa null). */
export const loadPublicStore = cache(async (slug: string): Promise<PublicStore | null> => {
  // Geçersiz adres API'ye hiç gitmez.
  if (!STORE_SLUG.test(slug)) return null;
  const result = await api<PublicStore>(`/v1/stores/${slug}`, { auth: false });
  return result.ok ? result.data : null;
});

/** Giriş yapmış kullanıcı bu mağazayı ya da satıcıyı takip ediyor mu; girişsizse istek atılmaz. */
export async function loadFollowing(target: FollowTarget): Promise<boolean> {
  const path = followPath(target);
  if (!path || !(await currentUser())) return false;
  const result = await api<{ following: boolean }>(path);
  return result.ok && result.data.following;
}

export async function loadFollowedStores(): Promise<readonly FollowedStore[]> {
  const result = await api<{ items: FollowedStore[] }>('/v1/me/followed-stores');
  return result.ok ? result.data.items : [];
}

export async function loadFollowedSellers(): Promise<readonly FollowedSeller[]> {
  const result = await api<{ items: FollowedSeller[] }>('/v1/me/followed-sellers');
  return result.ok ? result.data.items : [];
}

/** Takip edilen satıcı ve mağazaların en yeni ilanları. */
export async function loadFollowedListings(): Promise<readonly ListingCard[]> {
  const result = await api<{ items: ListingCard[] }>('/v1/me/followed-listings');
  return result.ok ? result.data.items : [];
}

/** Mağazanın yayındaki ürünleri; `q` ile mağaza içi arama. */
export function loadStoreProducts(sellerId: string, q: string | undefined, page: number) {
  const query = new URLSearchParams({
    seller: sellerId,
    sort: q ? 'recommended' : 'newest',
    size: String(STORE_PAGE_SIZE),
    page: String(page),
    // Mağaza içinde yer adı konum süzgecine çevrilmez.
    interpret: 'false',
    ...(q ? { q } : {}),
  });
  return api<SearchResult>(`/v1/search?${query}`, { auth: false });
}

/**
 * Seçili mağaza (çalışan mağaza adına çalışıyorsa): çerezdeki sahip ve üyelik bilgisi. Üyelik
 * kalktıysa yine döner (`active: false`); kullanıcı başlıktan kendi hesabına döner.
 */
export const actingStore = cache(
  async (): Promise<{ owner: string; membership: StoreMembership | null } | null> => {
    const env = serverEnv();
    const owner = validActAs((await cookies()).get(actAsCookieName(env.cookieSecure))?.value);
    if (!owner) return null;
    const memberships = await loadMemberships();
    return { owner, membership: memberships.find((m) => m.owner === owner) ?? null };
  },
);

/**
 * Yalnızca mağaza kategorilerinde ilan verebilir mi (giydirme d4): etkin mağazası var ya da bir
 * mağaza adına çalışıyor. Yalnızca seçenekleri gizlemek içindir; kuralı API uygular.
 */
export async function canListInStoreCategories(): Promise<boolean> {
  const acting = await actingStore();
  if (acting) return acting.membership?.active ?? false;
  const mine = await loadMyStore();
  return Boolean(mine?.store) && (mine?.subscriptions ?? []).some((s) => s.active);
}
