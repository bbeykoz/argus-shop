import { cookies } from 'next/headers';
import { cache } from 'react';
import { serverEnv } from '../env';
import { actAsCookieName, validActAs } from '../lib/act-as-cookie';
import type {
  MyStore,
  PublicStore,
  StoreActivityPage,
  StoreMembership,
  StoreTeam,
} from '../lib/stores';
import { STORE_SLUG } from '../lib/stores';
import { api } from './api';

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
