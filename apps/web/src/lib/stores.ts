import { slugify } from '@argus/i18n';
import type { SellerLevel } from '@argus/config';
import { decodeId, STORE_SLUG } from '@argus/types';
import type { MoneyView } from './listing-api';

/** Kurumsal mağaza (Faz 8f, ADR-0057, ADR-0058): API `StoresService` görünümleri. */

export type BusinessStatus = 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED';
export type StorePurchaseStatus = 'PENDING' | 'PAID' | 'FAILED';
export type StoreMethod = 'CARD' | 'WALLET';

export interface StoreView {
  readonly slug: string;
  readonly name: string;
  readonly about: string | null;
  readonly city: string | null;
  readonly logoUrl: string | null;
  readonly coverUrl: string | null;
}

export interface StorePlanView {
  readonly code: string;
  readonly categories: readonly string[];
  readonly quotas: Readonly<Record<string, number>>;
  readonly monthlyCredit: MoneyView;
  readonly seats: number;
  readonly periods: readonly { readonly months: number; readonly price: MoneyView }[];
}

export interface StoreSubscriptionView {
  readonly plan: string;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly active: boolean;
  readonly autoRenew: boolean;
  readonly renewMonths: number;
  readonly renewalPrice: MoneyView | null;
  readonly renewalFailed: boolean;
}

export interface StorePurchaseView {
  readonly id: string;
  readonly plan: string;
  readonly months: number;
  readonly method: StoreMethod;
  readonly status: StorePurchaseStatus;
  readonly renewal: boolean;
  readonly amount: MoneyView;
  readonly createdAt: string;
  readonly paidAt: string | null;
}

export interface MyStore {
  readonly businessStatus: BusinessStatus | null;
  readonly store: StoreView | null;
  readonly plans: readonly StorePlanView[];
  readonly subscriptions: readonly StoreSubscriptionView[];
  readonly quotas: readonly {
    readonly category: string;
    readonly limit: number | null;
    readonly used: number;
  }[];
  readonly credits: readonly {
    readonly plan: string;
    readonly amount: MoneyView;
    readonly available: MoneyView;
    readonly renewsAt: string;
  }[];
  readonly wallet: MoneyView;
  readonly vatRateBps: number;
  readonly purchases: readonly StorePurchaseView[];
}

export interface StorePurchaseResult {
  readonly purchase: StorePurchaseView;
  readonly redirectUrl: string | null;
}

export interface PublicStore extends StoreView {
  readonly sellerId: string;
  readonly plans: readonly string[];
  readonly categories: readonly string[];
  readonly since: string;
  /** Giydirme d1 (ADR-0099). */
  readonly followers: number;
  readonly listingCount: number;
  readonly rating: number | null;
  readonly reviewCount: number;
  readonly verified: boolean;
  readonly fast: boolean;
  readonly sales: number;
  readonly level: SellerLevel | null;
  /** Kapaksız mağazada en yeni ürünlerin fotoğrafları (en fazla 4). */
  readonly collage: readonly string[];
  /** Tatildeyse dönüş anı (ADR-0136). */
  readonly awayUntil: string | null;
}

/** Öne çıkan mağaza (`GET /v1/stores`). */
export interface FeaturedStore {
  readonly slug: string;
  readonly name: string;
  readonly city: string | null;
  readonly logoUrl: string | null;
  readonly followers: number;
  readonly rating: number | null;
  readonly reviewCount: number;
  readonly verified: boolean;
  readonly level: SellerLevel | null;
}

/** Takip düğmesinin hedefi: mağaza ya da mağazası olmayan satıcı (ADR-0133). */
export type FollowTarget =
  | { readonly kind: 'store'; readonly slug: string }
  | { readonly kind: 'seller'; readonly id: string };

/** Takip ucunun yolu; bozuk hedefte null (yol ekleme denemelerine karşı). */
export function followPath(target: FollowTarget): string | null {
  if (target.kind === 'store') {
    return STORE_SLUG.test(target.slug) ? `/v1/stores/${target.slug}/follow` : null;
  }
  return decodeId(target.id) ? `/v1/users/${target.id}/follow` : null;
}

/** `GET /v1/me/followed-sellers` öğesi. */
export interface FollowedSeller {
  readonly id: string;
  readonly name: string;
  readonly avatarUrl: string | null;
  readonly listingCount: number;
  readonly followedAt: string;
  readonly active: boolean;
}

export interface FollowedStore {
  readonly slug: string;
  readonly name: string;
  readonly logoUrl: string | null;
  readonly followedAt: string;
  /** Mağaza sayfası açık mı (etkin abonelik); kapalıysa bağlantı verilmez. */
  readonly active: boolean;
}

export const STORE_TABS = ['products', 'reviews', 'about'] as const;
export type StoreTab = (typeof STORE_TABS)[number];

/**
 * Mağaza sayfasının açık sekmesi: `?tab=`; geçersizse Ürünler. Yorum süzgeci ve imleci taşıyan
 * eski bağlantılar (`?rating=`, `?reviews=`) Değerlendirmeler'i açar.
 */
export function storeTab(query: {
  readonly tab?: string | readonly string[];
  readonly rating?: string | readonly string[];
  readonly reviews?: string | readonly string[];
}): StoreTab {
  const tab = STORE_TABS.find((t) => t === query.tab);
  if (tab) return tab;
  return query.rating !== undefined || query.reviews !== undefined ? 'reviews' : 'products';
}

/** Yalın mağaza sayfası ve sekmeleri indekslenir; arama, yorum süzgeci ve sonraki sayfalar hayır. */
export const storePageIndexed = (query: Readonly<Record<string, unknown>>): boolean =>
  ['q', 'page', 'rating', 'reviews', 'pick'].every((key) => query[key] === undefined);

export interface StoreTeam {
  readonly seats: { readonly limit: number; readonly used: number };
  readonly members: readonly {
    readonly id: string;
    readonly name: string | null;
    readonly joinedAt: string;
    readonly active: boolean;
  }[];
  readonly invites: readonly {
    readonly id: string;
    readonly expiresAt: string;
    readonly createdAt: string;
  }[];
}

export interface StoreInvite {
  readonly id: string;
  readonly code: string;
  readonly expiresAt: string;
}

export interface StoreActivityPage {
  readonly items: readonly {
    readonly id: string;
    readonly actor: { readonly id: string; readonly name: string | null };
    readonly action: string;
    readonly target: string | null;
    readonly createdAt: string;
  }[];
  readonly hasMore: boolean;
}

export interface StoreMembership {
  readonly owner: string;
  readonly store: { readonly slug: string; readonly name: string } | null;
  readonly joinedAt: string;
  readonly active: boolean;
}

/** Kota aşımı hatası (ADR-0057): arayüz mağaza paketlerine bağlar. */
export const isQuotaError = (error: { readonly code: string }) =>
  error.code === 'listing.errors.quotaExceeded';

/** Mağaza görselleri (API `/v1/me/store/:image`). */
export const STORE_IMAGES = ['logo', 'cover'] as const;
export type StoreImage = (typeof STORE_IMAGES)[number];

/** Etkinlik kaydındaki işlemler (API `@Delegable('<işlem>')`); çeviri anahtarı. */
export const ACTIVITY_ACTIONS = [
  'listing.created',
  'listing.updated',
  'listing.deleted',
  'listing.published',
  'listing.renewed',
  'listing.activated',
  'listing.deactivated',
  'listing.sold',
  'listing.photo_added',
  'listing.photos_reordered',
  'listing.photo_removed',
  'listing.video_added',
  'listing.video_removed',
  'message.sent',
  'message.photo_sent',
  'message.reported',
  'offer.created',
  'offer.accepted',
  'offer.rejected',
  'offer.withdrawn',
] as const;
export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number];

export const isActivityAction = (value: string): value is ActivityAction =>
  (ACTIVITY_ACTIONS as readonly string[]).includes(value);

/** Çeviri anahtarı: `listing.photo_added` → `listing_photo_added`. */
export const activityKey = (action: ActivityAction) => action.replace('.', '_');

/** Kaydın bağlantısı: ilan işlemi ilanın düzenleme sayfası, mesaj ve teklif sohbet. */
export function activityTarget(
  action: string,
  target: string | null,
): { readonly kind: 'listing' | 'conversation'; readonly id: string } | null {
  if (!target) return null;
  if (action.startsWith('listing.'))
    return action === 'listing.deleted' ? null : { kind: 'listing', id: target };
  if (action.startsWith('message.')) return { kind: 'conversation', id: target };
  return null;
}

export const isStoreMethod = (value: unknown): value is StoreMethod =>
  value === 'CARD' || value === 'WALLET';

/** Mağaza adresi (ortak kural): küçük harf, rakam ve tek tire; 3–40 karakter. */
export { STORE_SLUG } from '@argus/types';

/** Ad veya serbest metinden önerilen adres: Türkçe ve Kiril harfler Latin'e. */
export const suggestSlug = (name: string): string => slugify(name, 40);

/** Plan dönemi seçimi: `<plan>:<ay>` (tek seçim kutusu). */
export function parsePlanChoice(
  value: unknown,
): { readonly plan: string; readonly months: number } | null {
  if (typeof value !== 'string') return null;
  const match = /^([a-z][a-zA-Z]{1,39}):(\d{1,2})$/.exec(value);
  if (!match) return null;
  const months = Number(match[2]);
  return months >= 1 && months <= 24 ? { plan: match[1]!, months } : null;
}

/** Davet kodu kabaca biçimde mi (son denetim API'de). */
export const looksLikeInviteCode = (value: string) =>
  /^[0-9A-Za-z]{4}-?[0-9A-Za-z]{4}-?[0-9A-Za-z]{4}$/.test(value.trim());

/**
 * Mağaza adına işlem (ADR-0058): `X-Act-As` başlığı yalnızca API'nin `@Delegable()` uçlarına
 * gider. Kalan istekler (bildirimler, siparişler, cüzdan...) çalışanın kendi hesabıyla sürer.
 * Liste API'deki uç envanteri testiyle aynı tutulur.
 */
const DELEGABLE: readonly (readonly [string, RegExp])[] = [
  ['GET', /^\/v1\/me\/listings(\/counts)?$/],
  ['POST', /^\/v1\/me\/listings$/],
  ['GET', /^\/v1\/me\/listings\/[^/]+$/],
  ['PATCH', /^\/v1\/me\/listings\/[^/]+$/],
  ['DELETE', /^\/v1\/me\/listings\/[^/]+$/],
  [
    'POST',
    /^\/v1\/me\/listings\/[^/]+\/(publish|renew|activate|deactivate|sold|photos|photos\/upload-url)$/,
  ],
  ['PUT', /^\/v1\/me\/listings\/[^/]+\/photos\/order$/],
  ['GET', /^\/v1\/me\/listings\/[^/]+\/video$/],
  ['POST', /^\/v1\/me\/listings\/[^/]+\/video(\/upload-url)?$/],
  ['DELETE', /^\/v1\/me\/listings\/[^/]+\/video$/],
  ['DELETE', /^\/v1\/me\/listings\/[^/]+\/photos\/[^/]+$/],
  ['GET', /^\/v1\/conversations(\/unread)?$/],
  ['GET', /^\/v1\/conversations\/[^/]+(\/messages)?$/],
  ['POST', /^\/v1\/conversations\/[^/]+\/(messages|read|photos|photos\/uploads|offers|reports)$/],
  ['POST', /^\/v1\/offers\/[^/]+\/(accept|reject|withdraw)$/],
  ['POST', /^\/v1\/realtime\/tickets$/],
];

export function isDelegablePath(method: string, url: string): boolean {
  const path = url.split('?')[0]!;
  return DELEGABLE.some(([m, pattern]) => m === method && pattern.test(path));
}

/** Mağaza adına çalışma çerezinin değeri: mağaza sahibinin genel kimliği. */
export const ACT_AS = /^[a-z]{2}_[0-9a-f-]{36}$/;
