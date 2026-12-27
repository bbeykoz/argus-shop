import {
  AD_FORMATS,
  AD_POPUP_SLOTS,
  AD_SLOT_FORMATS,
  AD_SLOTS,
  type AdSlot,
  type MarketConfig,
} from '@argus/config';

/** Doğrudan satılan reklam (API `GET /v1/ads`, ADR-0059). */
export type AdReason = 'PLACEMENT' | 'CATEGORY' | 'LANGUAGE';

export interface AdImage {
  readonly url: string;
  readonly alt: string;
  readonly width: number;
  readonly height: number;
}

export interface AdItem {
  /** İmzalı jeton: gösterim ve tıklama yalnızca bununla sayılır. */
  readonly token: string;
  readonly advertiser: string;
  readonly payer: string | null;
  readonly reasons: readonly AdReason[];
  readonly desktop: AdImage;
  readonly mobile: AdImage | null;
}

export type AdItems = Partial<Readonly<Record<AdSlot, readonly AdItem[]>>>;

export { AD_SLOTS };
export type { AdSlot };

/** Sayfa türüne göre yerler. Dijital bölümde (e-pin/oyun) bölümün kendi yerleri kullanılır. */
export type AdPage = 'home' | 'category' | 'listing' | 'games';

export interface PageSlots {
  readonly banners: readonly AdSlot[];
  readonly popup: AdSlot | null;
}

/**
 * Sayfanın iki yanındaki dikey bannerlar ve göründükleri en dar ekran (px). Sınıflar
 * `components/ads/rails.ts` içindedir.
 */
export const AD_RAILS = {
  home: { left: 'HOME_LEFT', right: 'HOME_RIGHT', minWidth: 1400 },
  digital: { left: 'DIGITAL_LEFT', right: 'DIGITAL_RIGHT', minWidth: 1536 },
} as const satisfies Record<string, { left: AdSlot; right: AdSlot; minWidth: number }>;
export type AdRailPlace = keyof typeof AD_RAILS;

/** Yer yan banner ise hangi sayfanınki; değilse `null`. */
export function railOf(slot: AdSlot): AdRailPlace | null {
  const places = Object.keys(AD_RAILS) as AdRailPlace[];
  return places.find((p) => AD_RAILS[p].left === slot || AD_RAILS[p].right === slot) ?? null;
}

export function pageSlots(page: AdPage, digital: boolean): PageSlots {
  // Tüm Oyunlar: yalnızca duvardaki sponsorlu afiş.
  if (page === 'games') return { banners: ['GAMES_SPONSORED'], popup: null };
  if (digital) {
    const rails: AdSlot[] = [AD_RAILS.digital.left, AD_RAILS.digital.right];
    if (page === 'category') {
      return {
        banners: ['DIGITAL_TOP', ...rails, 'DIGITAL_SQUARE_ABOVE', 'DIGITAL_SQUARE_BELOW'],
        popup: 'DIGITAL_POPUP',
      };
    }
    if (page === 'listing') return { banners: ['LISTING_SIDE', ...rails], popup: 'DIGITAL_POPUP' };
  }
  if (page === 'home')
    return { banners: ['HOME_TOP', AD_RAILS.home.left, AD_RAILS.home.right], popup: 'SITE_POPUP' };
  if (page === 'category') return { banners: ['CATEGORY_TOP'], popup: 'SITE_POPUP' };
  return { banners: ['LISTING_SIDE'], popup: 'SITE_POPUP' };
}

/** Kategori anahtarı dijital bölümde mi (kök anahtar veya altı)? */
export function isDigitalKey(key: string | null | undefined, root: string): boolean {
  return !!key && (key === root || key.startsWith(`${root}.`));
}

/** Yerin kaynağı yapılandırmadan: doğrudan satış mı, reklam ağı mı (karışık yer yok). */
export function slotSource(config: MarketConfig, slot: AdSlot): 'DIRECT' | 'NETWORK' {
  return config.ads.slots[slot] ?? 'DIRECT';
}

// --- Yer işaretleri -------------------------------------------------------------------------------

export interface AdSize {
  readonly width: number;
  readonly height: number;
}

/** Vitrinin üstünde ve altında yan yana duran kareler. */
const SQUARE_SLOTS: readonly AdSlot[] = ['DIGITAL_SQUARE_ABOVE', 'DIGITAL_SQUARE_BELOW'];

/** Boş reklam yeri: deneme sitesinde sınırları ve adıyla çizilir (ADR-0110). */
export interface AdPlace {
  readonly slot: AdSlot;
  readonly source: 'DIRECT' | 'NETWORK';
  readonly desktop: AdSize;
  /** Dar ekrandaki biçim; yoksa masaüstü biçimi küçülür. */
  readonly mobile: AdSize | null;
  /** Yan yana duran aynı boydaki reklam sayısı. */
  readonly count: number;
  readonly popup: boolean;
}

/**
 * Sayfanın boş yerleri: markette açık olan ve şu an reklam gösterilmeyen. Reklam ağının geliştirme
 * kutusu (`stub`) reklam sayılmaz.
 */
export function emptyPlaces(
  config: MarketConfig,
  page: PageSlots,
  shown: {
    readonly direct: AdItems;
    readonly network: readonly AdSlot[];
    readonly adNetwork: AdNetwork;
  },
): AdPlace[] {
  const slots = [...page.banners, ...(page.popup ? [page.popup] : [])];
  return slots.flatMap((slot): AdPlace[] => {
    const source = config.ads.slots[slot];
    if (!source) return [];
    const filled =
      source === 'DIRECT'
        ? (shown.direct[slot]?.length ?? 0) > 0
        : shown.network.includes(slot) &&
          shown.adNetwork.kind === 'adsense' &&
          shown.adNetwork.units[slot] !== undefined;
    if (filled) return [];
    const formats = AD_SLOT_FORMATS[slot];
    return [
      {
        slot,
        source,
        desktop: AD_FORMATS[formats.desktop],
        mobile: formats.mobile ? AD_FORMATS[formats.mobile] : null,
        count: SQUARE_SLOTS.includes(slot) ? config.ads.squareCount : 1,
        popup: AD_POPUP_SLOTS.includes(slot),
      },
    ];
  });
}

/** Yerde çizilecek bir şey var mı: reklam, reklam ağının kutusu ya da deneme sitesinin işareti? */
export function hasAd(
  ads: {
    readonly direct: AdItems;
    readonly network: readonly AdSlot[];
    readonly adNetwork: AdNetwork;
    readonly places: readonly AdPlace[];
  },
  slot: AdSlot,
): boolean {
  if ((ads.direct[slot]?.length ?? 0) > 0 || ads.places.some((p) => p.slot === slot)) return true;
  if (!ads.network.includes(slot)) return false;
  const { adNetwork } = ads;
  return (
    adNetwork.kind === 'stub' ||
    (adNetwork.kind === 'adsense' && adNetwork.units[slot] !== undefined)
  );
}

// --- Çerez onayı ----------------------------------------------------------------------------------

/** Onay metni değişince sürüm artar; eski onay geçersiz sayılır ve bant yeniden çıkar. */
export const CONSENT_VERSION = 1;
const CONSENT_MAX_AGE_SECONDS = 180 * 24 * 60 * 60;
const CONSENT_VALUE = /^v(\d+)\.ads-([01])$/;

export interface Consent {
  /** Reklam çerezleri (reklam ağı). Zorunlu çerezler onaya bağlı değildir. */
  readonly ads: boolean;
}

export function consentCookieName(secure: boolean): string {
  return secure ? '__Host-argus_consent' : 'argus_consent';
}

/** Çerezdeki tercih; yoksa, bozuksa veya eski sürümse `null` (bant gösterilir). */
export function parseConsent(value: string | undefined): Consent | null {
  const match = value ? CONSENT_VALUE.exec(value) : null;
  if (!match || Number(match[1]) !== CONSENT_VERSION) return null;
  return { ads: match[2] === '1' };
}

export function consentCookie(consent: Consent, secure: boolean) {
  return {
    name: consentCookieName(secure),
    value: `v${CONSENT_VERSION}.ads-${consent.ads ? 1 : 0}`,
    options: {
      httpOnly: true,
      secure,
      sameSite: 'lax' as const,
      path: '/',
      maxAge: CONSENT_MAX_AGE_SECONDS,
    },
  };
}

// --- Reklam ağı -----------------------------------------------------------------------------------

export type AdNetwork =
  | { readonly kind: 'off' }
  | { readonly kind: 'stub' }
  | {
      readonly kind: 'adsense';
      readonly client: string;
      readonly units: Partial<Readonly<Record<AdSlot, string>>>;
    };

const ADSENSE_UNIT = /^\d{6,20}$/;

/** `LISTING_SIDE=1234567890,DIGITAL_LEFT=…` biçimindeki birim listesi; bozuk girdi hata verir. */
export function parseAdUnits(raw: string): Partial<Record<AdSlot, string>> {
  const units: Partial<Record<AdSlot, string>> = {};
  for (const part of raw.split(',').map((p) => p.trim())) {
    if (!part) continue;
    const [slot, unit] = part.split('=').map((p) => p.trim());
    if (!AD_SLOTS.includes(slot as AdSlot) || !unit || !ADSENSE_UNIT.test(unit)) {
      throw new Error(`Geçersiz reklam birimi: ${part}`);
    }
    units[slot as AdSlot] = unit;
  }
  return units;
}

// --- Pop-up ---------------------------------------------------------------------------------------

export const POPUP_STORAGE_PREFIX = 'argus.adPopup.';

/** Pop-up son gösterimden `hours` saat geçtiyse yeniden gösterilebilir. */
export function popupDue(lastShown: string | null, now: number, hours: number): boolean {
  const last = lastShown ? Number(lastShown) : NaN;
  return !Number.isFinite(last) || now - last >= hours * 60 * 60 * 1000;
}
