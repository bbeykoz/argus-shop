import { LOCALES, type Locale } from '@argus/types';

/**
 * Dile göre çevrilmiş sayfa yolları (Faz 1 kararı). Web yönlendirmesi (next-intl `pathnames`) ve
 * API'nin e-postadaki bağlantıları aynı tablodan okur. Bulgarca yollar resmî transliterasyonla
 * Latin harfe çevrilir (CLAUDE.md 6.2).
 */
export const LOCALIZED_PATHS = {
  register: { tr: '/kayit', bg: '/registratsiya', en: '/register' },
  login: { tr: '/giris', bg: '/vhod', en: '/login' },
  verifyEmail: { tr: '/e-posta-dogrula', bg: '/potvardi-imeyl', en: '/verify-email' },
  /** Google / Apple'dan dönüş (rakip 3a, ADR-0121); sağlayıcıda kayıtlı adresle aynı olmalı. */
  socialCallback: { tr: '/giris/donus', bg: '/vhod/vrashtane', en: '/login/callback' },
  /** Geliştirme onay sayfası; gerçek sağlayıcıda kendi ekranı açılır. */
  devSocial: {
    tr: '/dev-social/[provider]',
    bg: '/dev-social/[provider]',
    en: '/dev-social/[provider]',
  },
  /** Bültenden çıkış (rakip 3a, ADR-0122); anahtar URL parçasında gelir. */
  newsletterUnsubscribe: {
    tr: '/bulten-iptal',
    bg: '/otkaz-ot-byuletin',
    en: '/newsletter/unsubscribe',
  },
  forgotPassword: { tr: '/sifremi-unuttum', bg: '/zabravena-parola', en: '/forgot-password' },
  resetPassword: { tr: '/sifre-sifirla', bg: '/nova-parola', en: '/reset-password' },
  account: { tr: '/hesabim', bg: '/profil', en: '/account' },
  accountPhone: { tr: '/hesabim/telefon', bg: '/profil/telefon', en: '/account/phone' },
  accountSecurity: { tr: '/hesabim/guvenlik', bg: '/profil/sigurnost', en: '/account/security' },
  accountVerification: {
    tr: '/hesabim/dogrulama',
    bg: '/profil/proverka',
    en: '/account/verification',
  },
  accountPrivacy: { tr: '/hesabim/gizlilik', bg: '/profil/poveritelnost', en: '/account/privacy' },
  accountListings: { tr: '/hesabim/ilanlar', bg: '/profil/obyavi', en: '/account/listings' },
  /** Excel ile toplu ürün yükleme (ADR-0139). */
  accountListingsUpload: {
    tr: '/hesabim/ilanlar/toplu-yukle',
    bg: '/profil/obyavi/masovo-kachvane',
    en: '/account/listings/upload',
  },
  /** Excel ile toplu fiyat ve stok güncelleme (ADR-0151). */
  accountListingsPrices: {
    tr: '/hesabim/ilanlar/fiyat-ve-stok',
    bg: '/profil/obyavi/tseni-i-nalichnost',
    en: '/account/listings/prices',
  },
  /** Satış özeti: görüntüleme, favori, mesaj ve satış (ADR-0125). */
  accountSales: { tr: '/hesabim/satis-ozeti', bg: '/profil/prodazhbi', en: '/account/sales' },
  /** Dijital ilanın kodları ve stoku (satıcı, Faz 6g). */
  accountListingStock: {
    tr: '/hesabim/ilanlar/[id]/stok',
    bg: '/profil/obyavi/[id]/nalichnost',
    en: '/account/listings/[id]/stock',
  },
  /** İlanı öne çıkarma: doping ve vitrin satın alma (Faz 8e). */
  accountListingPromote: {
    tr: '/hesabim/ilanlar/[id]/one-cikar',
    bg: '/profil/obyavi/[id]/promotsiya',
    en: '/account/listings/[id]/promote',
  },
  /** Favorilere özel fiyat (rakip farkı 2, ADR-0130). */
  accountListingFavoriteOffer: {
    tr: '/hesabim/ilanlar/[id]/ozel-fiyat',
    bg: '/profil/obyavi/[id]/spetsialna-tsena',
    en: '/account/listings/[id]/favorite-offer',
  },
  /** Camına as: ilanın basılacak afişi (ADR-0143). */
  accountListingPoster: {
    tr: '/hesabim/ilanlar/[id]/afis',
    bg: '/profil/obyavi/[id]/plakat',
    en: '/account/listings/[id]/poster',
  },
  /** Mağazam: mağaza bilgileri, abonelik planları ve otomatik yenileme (Faz 8f). */
  accountStore: { tr: '/hesabim/magaza', bg: '/profil/magazin', en: '/account/store' },
  accountStoreCoupons: {
    tr: '/hesabim/magaza/kuponlar',
    bg: '/profil/magazin/kuponi',
    en: '/account/store/coupons',
  },
  /** Çoklu alım kampanyaları (ADR-0144). */
  accountStoreMultiBuy: {
    tr: '/hesabim/magaza/coklu-alim',
    bg: '/profil/magazin/poveche-broya',
    en: '/account/store/multi-buy',
  },
  accountCoupons: { tr: '/hesabim/kuponlar', bg: '/profil/kuponi', en: '/account/coupons' },
  /** Arkadaş daveti (rakip 2, ADR-0120). */
  invite: { tr: '/davet/[code]', bg: '/pokana/[code]', en: '/invite/[code]' },
  /** Herkese açık mağaza sayfası (Faz 8f). */
  store: { tr: '/magaza/[slug]', bg: '/magazin/[slug]', en: '/store/[slug]' },
  accountFavorites: { tr: '/hesabim/favoriler', bg: '/profil/lyubimi', en: '/account/favorites' },
  accountNotifications: {
    tr: '/hesabim/bildirimler',
    bg: '/profil/izvestiya',
    en: '/account/notifications',
  },
  accountFollowedStores: {
    tr: '/hesabim/takip-edilen-magazalar',
    bg: '/profil/sledvani-magazini',
    en: '/account/followed-stores',
  },
  accountBuyRequests: {
    tr: '/hesabim/alim-ilanlari',
    bg: '/profil/tarsya-da-kupya',
    en: '/account/wanted',
  },
  /** Adres defteri (ADR-0126). */
  accountAddresses: { tr: '/hesabim/adreslerim', bg: '/profil/adresi', en: '/account/addresses' },
  /** Birlikte seçelim: bağlantıyla açılan oylama (ADR-0143). */
  board: {
    tr: '/birlikte-secelim/[token]',
    bg: '/izberi-zaedno/[token]',
    en: '/choose-together/[token]',
  },
  /** Garajım ve Evim (ADR-0141). */
  /** Ev gezme randevuları (ADR-0149). */
  accountViewings: {
    tr: '/hesabim/gezme-randevulari',
    bg: '/profil/ogledi',
    en: '/account/viewings',
  },
  accountListingViewings: {
    tr: '/hesabim/ilanlar/[id]/gezme-saatleri',
    bg: '/profil/obyavi/[id]/chasove-za-ogled',
    en: '/account/listings/[id]/viewings',
  },
  accountGarage: { tr: '/hesabim/garajim', bg: '/profil/garazh', en: '/account/garage' },
  accountSavedSearches: {
    tr: '/hesabim/aramalar',
    bg: '/profil/tarseniya',
    en: '/account/saved-searches',
  },
  /** Siparişlerim ve sipariş ayrıntısı (Faz 5; sayfalar 5f'de). */
  accountOrders: { tr: '/hesabim/siparisler', bg: '/profil/porachki', en: '/account/orders' },
  order: {
    tr: '/hesabim/siparisler/[id]',
    bg: '/profil/porachki/[id]',
    en: '/account/orders/[id]',
  },
  /** Siparişin uyuşmazlık ekranı: sorun bildirme, yanıt, iade, hakem kararı, itiraz (Faz 7g). */
  orderDispute: {
    tr: '/hesabim/siparisler/[id]/sorun',
    bg: '/profil/porachki/[id]/problem',
    en: '/account/orders/[id]/dispute',
  },
  /** Hesap yaptırımları, gerekçeleri ve itiraz (Faz 7e; sayfa 7h'de). */
  accountPenalties: {
    tr: '/hesabim/yaptirimlar',
    bg: '/profil/sanktsii',
    en: '/account/penalties',
  },
  /** Giriş yapmadan yasa dışı içerik bildirimi (DSA md. 16, Faz 7e; sayfa 7h'de). */
  dsaNotice: {
    tr: '/yasa-disi-icerik-bildir',
    bg: '/signal-za-nezakonno-sadarzhanie',
    en: '/report-illegal-content',
  },
  dsaConfirm: {
    tr: '/yasa-disi-icerik-bildir/onay',
    bg: '/signal-za-nezakonno-sadarzhanie/potvarzhdenie',
    en: '/report-illegal-content/confirm',
  },
  /** Destek talepleri: liste, yeni talep ve yazışma (Faz 8j). */
  accountSupport: { tr: '/hesabim/destek', bg: '/profil/poddrazhka', en: '/account/support' },
  accountSupportNew: {
    tr: '/hesabim/destek/yeni',
    bg: '/profil/poddrazhka/nov',
    en: '/account/support/new',
  },
  accountSupportTicket: {
    tr: '/hesabim/destek/[id]',
    bg: '/profil/poddrazhka/[id]',
    en: '/account/support/[id]',
  },
  /** Satıcı cüzdanı: bakiye, para çekme ve hareketler (Faz 5g). */
  accountWallet: { tr: '/hesabim/cuzdan', bg: '/profil/portfeyl', en: '/account/wallet' },
  listing: { tr: '/ilan/[slug]', bg: '/obyava/[slug]', en: '/listing/[slug]' },
  /** Faz 2 kategori adresi; Faz 3c'den beri kök adrese (`/tr/vasita/otomobil`) 308 ile yönlenir. */
  category: { tr: '/kategori/[slug]', bg: '/kategoria/[slug]', en: '/category/[slug]' },
  /** Dünya sayfası: vasıta-emlak, ikinci el, mağazalar, oyun (giydirme a, ADR-0094). */
  world: { tr: '/kesfet/[world]', bg: '/razgledai/[world]', en: '/explore/[world]' },
  search: { tr: '/arama', bg: '/tarsene', en: '/search' },
  userProfile: { tr: '/kullanici/[id]', bg: '/potrebitel/[id]', en: '/user/[id]' },
  postListing: { tr: '/ilan-ver', bg: '/publikuvay-obyava', en: '/post-listing' },
  editListing: {
    tr: '/ilan-ver/[id]',
    bg: '/publikuvay-obyava/[id]',
    en: '/post-listing/[id]',
  },
  notifications: { tr: '/bildirimler', bg: '/izvestiya', en: '/notifications' },
  messages: { tr: '/mesajlar', bg: '/saobshteniya', en: '/messages' },
  conversation: { tr: '/mesajlar/[id]', bg: '/saobshteniya/[id]', en: '/messages/[id]' },
  /** Güvenli Öde ile satın alma (Hemen Al; teklif için `?offer=`). */
  cart: { tr: '/sepet', bg: '/kolichka', en: '/cart' },
  cartCheckout: { tr: '/sepet/odeme', bg: '/kolichka/plashtane', en: '/cart/checkout' },
  checkoutGroup: {
    tr: '/sepet/siparis/[id]',
    bg: '/kolichka/porachka/[id]',
    en: '/cart/order/[id]',
  },
  buy: { tr: '/satin-al/[listingId]', bg: '/kupi/[listingId]', en: '/buy/[listingId]' },
  /**
   * Geliştirme ödeme kuruluşunun sayfası (ADR-0031). Yol API'deki taklitle aynı olmalı:
   * `/{locale}/dev-payment/{session}`. Gerçek kuruluşta kuruluşun kendi sayfası açılır.
   */
  devPayment: {
    tr: '/dev-payment/[session]',
    bg: '/dev-payment/[session]',
    en: '/dev-payment/[session]',
  },
  /** Kabul edilen teklifin ödeme sayfası (Güvenli Öde Faz 5'te). */
  checkout: { tr: '/odeme/[offerId]', bg: '/plashtane/[offerId]', en: '/checkout/[offerId]' },
  /** Kullanıcı içeriğindeki dış bağlantının uyarı sayfası (ADR-0025). */
  externalLink: { tr: '/dis-baglanti', bg: '/vanshna-vrazka', en: '/external-link' },
  /** Güvenli alışveriş: resmî alan adları ve sahte site bildirimi (Faz 7f, ADR-0049). */
  safety: {
    tr: '/guvenli-alisveris',
    bg: '/bezopasno-pazaruvane',
    en: '/safe-shopping',
  },
  /** Haftanın fırsatları (rakip farkı 3, ADR-0131). */
  deals: { tr: '/haftanin-firsatlari', bg: '/oferti-na-sedmitsata', en: '/deals' },
  /** Kombin yap (ADR-0145). */
  outfit: { tr: '/kombin-yap', bg: '/napravi-viziya', en: '/outfit' },
  /** Takas masası (ADR-0148). */
  swap: { tr: '/takas/[listingId]', bg: '/razmyana/[listingId]', en: '/swap/[listingId]' },
  /** Alım ilanları (rakip farkı 6, ADR-0134). */
  buyRequests: { tr: '/alim-ilanlari', bg: '/tarsya-da-kupya', en: '/wanted' },
  buyRequestNew: { tr: '/alim-ilanlari/yeni', bg: '/tarsya-da-kupya/nova', en: '/wanted/new' },
  buyRequest: {
    tr: '/alim-ilanlari/[id]',
    bg: '/tarsya-da-kupya/[id]',
    en: '/wanted/[id]',
  },
  /** Emlak endeksi: ülke, il ve ilçenin metrekare fiyatı (rakip farkı 4, ADR-0132). */
  propertyIndex: { tr: '/emlak-endeksi', bg: '/indeks-na-imotite', en: '/property-index' },
  propertyIndexCity: {
    tr: '/emlak-endeksi/[city]',
    bg: '/indeks-na-imotite/[city]',
    en: '/property-index/[city]',
  },
  propertyIndexDistrict: {
    tr: '/emlak-endeksi/[city]/[district]',
    bg: '/indeks-na-imotite/[city]/[district]',
    en: '/property-index/[city]/[district]',
  },
  /** Kurumsal sayfalar (göze çarpanlar 4). */
  about: { tr: '/hakkimizda', bg: '/za-nas', en: '/about' },
  contact: { tr: '/iletisim', bg: '/kontakti', en: '/contact' },
  faq: { tr: '/sss', bg: '/vaprosi', en: '/faq' },
  /** Yasal metinler (Faz 9a, ADR-0066); metin adres parçası dilden bağımsız (`terms`). */
  legal: { tr: '/yasal', bg: '/pravna-informatsiya', en: '/legal' },
  legalDocument: {
    tr: '/yasal/[slug]',
    bg: '/pravna-informatsiya/[slug]',
    en: '/legal/[slug]',
  },
} as const satisfies Record<string, Record<Locale, `/${string}`>>;

export type LocalizedPage = keyof typeof LOCALIZED_PATHS;

/**
 * next-intl `pathnames` tablosu: iç yol (İngilizce) → dile göre yol. Web yönlendirmesi bunu
 * kullanır; böylece API'nin e-postalardaki bağlantılarıyla aynı kaynaktan beslenir.
 */
export type InternalPath = '/' | '/[...path]' | (typeof LOCALIZED_PATHS)[LocalizedPage]['en'];

/**
 * Kategori sayfaları kökte, kategori adres parçalarından oluşur (`/tr/vasita/otomobil/renault`).
 * Sabit sayfalar önceliklidir; eşleşmeyen yol kategori sayfasına düşer (Faz 3 kararı).
 */
const CATEGORY_PATH = '/[...path]';

export function intlPathnames(): Record<InternalPath, Record<Locale, string>> {
  const table: Record<string, Record<Locale, string>> = {
    '/': { tr: '/', bg: '/', en: '/' },
    [CATEGORY_PATH]: { tr: CATEGORY_PATH, bg: CATEGORY_PATH, en: CATEGORY_PATH },
  };
  for (const paths of Object.values(LOCALIZED_PATHS)) table[paths.en] = { ...paths };
  return table as Record<InternalPath, Record<Locale, string>>;
}

/** Sabit sayfaların ilk yol parçaları: kök kategori adres parçası bunlardan biri olamaz. */
export function reservedSegments(locale: Locale): string[] {
  const first = Object.values(LOCALIZED_PATHS).map((paths) => paths[locale].split('/')[1]!);
  return [...new Set(first)];
}

/**
 * Sitedeki bir sayfanın tam adresi: `https://argus.bg/bg/nova-parola#token=...`.
 * Tek kullanımlık tokenlar URL parçasında (`#`) taşınır: sunucuya, loglara ve Referer başlığına
 * gitmez; sayfa onu okuyup API'ye POST eder.
 */
export function localizedUrl(
  baseUrl: string,
  locale: Locale,
  page: LocalizedPage,
  fragment?: Readonly<Record<string, string>>,
  params?: Readonly<Record<string, string>>,
): string {
  const path = LOCALIZED_PATHS[page][locale].replace(/\[(\w+)\]/g, (_, key: string) => {
    const value = params?.[key];
    if (value === undefined) throw new RangeError(`Yol parametresi eksik: ${key}`);
    return encodeURIComponent(value);
  });
  const url = new URL(`/${locale}${path}`, baseUrl);
  if (fragment) url.hash = new URLSearchParams(fragment).toString();
  return url.href;
}

/**
 * Mobil uygulamanın kendisi açtığı sayfalar (ADR-0072). Bunların web adresleri uygulama
 * bağlantısıdır (iOS universal link, Android App Link); gerisi uygulama içi tarayıcıda açılır.
 */
export const APP_LINK_PAGES = [
  'listing',
  'messages',
  'conversation',
  'notifications',
  'order',
  'userProfile',
  'store',
  'accountListings',
] as const satisfies readonly LocalizedPage[];

export type AppLinkPage = (typeof APP_LINK_PAGES)[number];

/** Uygulama bağlantısı yol kalıpları (`/tr/ilan/*`): parametre parçası `*` olur. */
export function appLinkPatterns(locales: readonly Locale[] = LOCALES): string[] {
  return locales.flatMap((locale) =>
    APP_LINK_PAGES.map(
      (page) => `/${locale}${LOCALIZED_PATHS[page][locale].replace(/\[\w+\]/g, '*')}`,
    ),
  );
}

export interface LocalizedMatch {
  readonly locale: Locale;
  readonly page: LocalizedPage;
  readonly params: Readonly<Record<string, string>>;
}

/**
 * `localizedUrl`'in tersi: yol (`/bg/saobshteniya/abc`) → dil, sayfa ve parametreler. Kategori
 * gibi tabloda olmayan yollar null; birden çok eşleşmede en az parametrelisi. Derin bağlantı ve push hedefi için (ADR-0072).
 */
export function matchLocalizedPath(pathname: string): LocalizedMatch | null {
  const [, prefix, ...rest] = pathname.split('/');
  const locale = LOCALES.find((l) => l === prefix);
  if (!locale) return null;
  const parts = rest.filter((part) => part !== '');
  let best: LocalizedMatch | null = null;
  for (const [page, paths] of Object.entries(LOCALIZED_PATHS) as [
    LocalizedPage,
    Record<Locale, string>,
  ][]) {
    const pattern = paths[locale].split('/').slice(1);
    if (pattern.length !== parts.length) continue;
    const params: Record<string, string> = {};
    const matched = pattern.every((segment, i) => {
      const key = /^\[(\w+)\]$/.exec(segment)?.[1];
      if (!key) return segment === parts[i];
      try {
        params[key] = decodeURIComponent(parts[i]!);
        return params[key] !== '';
      } catch {
        return false;
      }
    });
    // Sabit parça parametreden önceliklidir (`/destek/yeni` ile `/destek/[id]`).
    if (matched && (!best || Object.keys(params).length < Object.keys(best.params).length)) {
      best = { locale, page, params };
    }
  }
  return best;
}

/**
 * Ödeme kuruluşu yönlendirmesi yalnızca http(s) adrese (API'den gelir; kuruluşun sayfası başka
 * alan adında olabilir). Başka şema (`javascript:` vb.) reddedilir.
 */
export function safeRedirectUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}
