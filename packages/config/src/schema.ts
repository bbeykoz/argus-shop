import { currencySchema, localeSchema, marketSchema, SOCIAL_PROVIDERS } from '@argus/types';
import { z } from 'zod';
import { HERO_TARGETS, HERO_THEME_IDS, isBuiltInSlide } from './home-hero.config.js';

/** Yasal metin sürümü: `2026-12-07` gibi yayın tarihi veya `v1.2`. */
const legalVersion = z.string().regex(/^[\w.-]{1,20}$/);

/**
 * Güven puanı ağırlıkları (0–100 arası puana katkı) ve düşük puan cezası.
 */
export const trustWeightsSchema = z.object({
  emailVerified: z.number().int().min(0).max(100),
  phoneVerified: z.number().int().min(0).max(100),
  identityVerified: z.number().int().min(0).max(100),
  bankAccount: z.number().int().min(0).max(100),
  business: z.number().int().min(0).max(100),
  twoFactor: z.number().int().min(0).max(100),
  /** Her tam ay üyelik için puan; üst sınır `accountAgeMax`. */
  accountAgePerMonth: z.number().int().min(0).max(100),
  accountAgeMax: z.number().int().min(0).max(100),
  /**
   * Düşük puan cezası (Faz 8i, ADR-0061): yeterli yorumla ortalama 4'ün altındaysa puandan
   * `ratingPenaltyMax × (4 − ortalama) / 3` düşülür (1 yıldızda tamamı). Toplam sınırına girmez.
   */
  ratingPenaltyMax: z.number().int().min(0).max(50),
});

/** İlan kuralları (Faz 2b). Doping ürünleri ayrı (`promotions`, Faz 8e). */
export const listingRulesSchema = z.object({
  /** Yayına alındıktan veya yenilendikten sonra ilanın yayında kalacağı gün. */
  durationDays: z.number().int().min(1).max(365),
  /** Süresi bitmeden en erken kaç gün kala yenilenebilir. */
  renewWindowDays: z.number().int().min(0).max(30),
  /** Süresi dolan ilan en geç kaç gün içinde yenilenebilir (sonra yeniden yayınlama gerekir). */
  expiredRenewDays: z.number().int().min(0).max(365),
  /** "Fiyatı düştü" rozetinin son fiyat düşüşünden sonra gösterildiği gün. */
  priceDropBadgeDays: z.number().int().min(0).max(90),
  /**
   * Haftanın fırsatları (ADR-0131): son `days` günde fiyatı en az `minPercent` düşen ilanlar. Düşüş
   * `stores.priceDrop` kuralıyla ölçülür; onun `windowDays` süresinden eski düşüş görünmez.
   */
  weeklyDeals: z.object({
    enabled: z.boolean(),
    days: z.number().int().min(1).max(30),
    minPercent: z.number().int().min(1).max(90),
  }),
  /** Kullanıcı başına taslak sınırı (kötüye kullanım ve depolama için). */
  maxDrafts: z.number().int().min(1).max(1000),
  /** Fiyat üst sınırı (kuruş/cent). */
  maxPriceMinor: z.number().int().positive().refine(Number.isSafeInteger),
  /** Fotoğraf kuralları (ADR-0013). */
  photos: z.object({
    /** İlan başına en fazla fotoğraf. */
    max: z.number().int().min(1).max(50),
    /** Yüklenen dosyanın en büyük boyutu (bayt). */
    maxBytes: z
      .number()
      .int()
      .min(100_000)
      .max(50 * 1024 * 1024),
    /** Yayın için ilan tipine göre en az fotoğraf; verilmeyen tipte 0. */
    minByType: z.partialRecord(
      z.enum(['PHYSICAL', 'REAL_ESTATE', 'VEHICLE', 'SERVICE', 'JOB', 'DIGITAL']),
      z.number().int().min(0).max(50),
    ),
  }),
  /** İlan videosu (rakip 3b, ADR-0123): ilan başına bir video. */
  video: z.object({
    enabled: z.boolean(),
    /** En uzun süre (saniye). */
    maxSeconds: z.number().int().min(5).max(180),
    /** Yüklenen dosyanın en büyük boyutu (bayt). */
    maxBytes: z
      .number()
      .int()
      .min(1024 * 1024)
      .max(100 * 1024 * 1024),
    /** Bir satıcının günde yükleyebileceği video. */
    perDay: z.number().int().min(1).max(1000),
  }),
  /** Arama kutusunda fotoğrafla arama (rakip 3c, ADR-0124). */
  photoSearch: z.object({ enabled: z.boolean() }),
  /**
   * İlan incelemesi (ADR-0014). `auto`: temiz ilan doğrudan yayına çıkar, otomatik moderasyonun
   * işaretlediği ilan moderatöre düşer. `manual`: her yayın ve içerik değişikliği moderatör onayı
   * bekler (ör. yeni açılan bir markette veya saldırı döneminde).
   */
  reviewMode: z.enum(['manual', 'auto']),
  /**
   * Bu kadar farklı kullanıcının açık şikâyeti olan ilan moderasyon kuyruğuna işaretlenir (ilan
   * yayında kalır; otomatik gizleme yok).
   */
  reportThreshold: z.number().int().min(1).max(100),
  /** Kullanıcı başına favori listesi ve kayıtlı arama sınırları. */
  maxFavoriteLists: z.number().int().min(1).max(100),
  maxSavedSearches: z.number().int().min(1).max(200),
});

/** Mesajlaşma (Faz 4, ADR-0024). */
/** İleti uyarı türleri (dolandırıcılık bulguları). Çeviri: `messaging.warnings.*`. */
export const MESSAGE_WARNINGS = [
  'iban',
  'phone',
  'email',
  'social',
  'messenger',
  'paymentLink',
] as const;
export type MessageWarning = (typeof MESSAGE_WARNINGS)[number];

export const messagingSchema = z.object({
  /** Mesaj ve teklif göndermek için en az KYC seviyesi (1: telefon doğrulandı). */
  minKycLevel: z.number().int().min(0).max(3),
  /** Bir kullanıcının bir saatte açabileceği en fazla yeni sohbet (spam sınırı). */
  newConversationsPerHour: z.number().int().min(1).max(1000),
  /** Teklifin yanıtlanmazsa düştüğü süre (saat). */
  offerHours: z.number().int().min(1).max(720),
  /**
   * Favorilere özel fiyat (ADR-0130): satıcının ilanı favorileyenlere verdiği süreli teklif.
   * İndirim, güncel fiyat ile `referenceDays` içindeki en düşük fiyattan küçük olana göre ölçülür.
   */
  favoriteOffer: z
    .object({
      enabled: z.boolean(),
      /** Teklifin geçerlilik süresi (saat). */
      hours: z.number().int().min(1).max(168),
      /** Aynı ilana iki teklif arasındaki en kısa süre (saat). */
      cooldownHours: z.number().int().min(1).max(720),
      minDiscountBps: z.number().int().min(100).max(9000),
      maxDiscountBps: z.number().int().min(100).max(9000),
      referenceDays: z.number().int().min(0).max(90),
    })
    .refine((o) => o.maxDiscountBps > o.minDiscountBps, {
      message: 'maxDiscountBps minDiscountBps değerinden büyük olmalı',
      path: ['maxDiscountBps'],
    }),
  /**
   * Dolandırıcılık önleme (ADR-0025): iletide platform dışı iletişim veya ödeme bulgusu uyarı
   * bandı çıkarır. `strikeKinds` içindeki bulgular ihlal sayılır; `strikeWindowDays` içinde
   * `restrictAfter` farklı sohbette ihlal eden hesap `restrictHours` saat mesaj gönderemez.
   */
  fraud: z.object({
    strikeKinds: z.array(z.enum(MESSAGE_WARNINGS)),
    strikeWindowDays: z.number().int().min(1).max(90),
    restrictAfter: z.number().int().min(1).max(100),
    restrictHours: z
      .number()
      .int()
      .min(1)
      .max(24 * 90),
  }),
});

/**
 * Bildirim merkezi (Faz 4e, ADR-0028). Tür: tek olay (ör. teklif kabul edildi); kategori:
 * kullanıcının tercih ettiği grup. Kanal tercihleri kategori × kanal olarak tutulur.
 */
export const NOTIFICATION_CHANNELS = ['inApp', 'email', 'sms', 'push'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_CATEGORIES = [
  'messages',
  'offers',
  'questions',
  'priceDrops',
  'savedSearches',
  'storeFollows',
  'garage',
  'viewings',
  'security',
  'orders',
  'account',
  'support',
] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const NOTIFICATION_TYPES = {
  messageNew: 'messages',
  /** Birlikte seçelim listesine yeni bir kişi oy verdi (ADR-0143). */
  boardVote: 'messages',
  offerReceived: 'offers',
  offerCountered: 'offers',
  offerAccepted: 'offers',
  offerRejected: 'offers',
  /** Satıcının ilanı favorileyenlere verdiği süreli özel fiyat (ADR-0130). */
  favoriteOffer: 'offers',
  /** İlandaki soru ve satıcının cevabı (giydirme e3, ADR-0108). */
  questionReceived: 'questions',
  questionAnswered: 'questions',
  /** Alım ilanına önerilen ilan (rakip farkı 6, ADR-0134). */
  buyRequestOffer: 'offers',
  priceDrop: 'priceDrops',
  savedSearch: 'savedSearches',
  storeNewListings: 'storeFollows',
  /** Tatildeyken ilanı favoriye eklenen satıcı döndü (ADR-0136). */
  sellerBack: 'storeFollows',
  /** Garajdaki aracın muayenesi, sigortası (ADR-0141). */
  garageReminder: 'garage',
  /** Ev gezme randevusu (ADR-0149): alındı, iptal edildi, yaklaşıyor. */
  viewingBooked: 'viewings',
  viewingCancelled: 'viewings',
  viewingReminder: 'viewings',
  newSignIn: 'security',
  passwordChanged: 'security',
  orderPaid: 'orders',
  digitalSold: 'orders',
  digitalCodesReady: 'orders',
  orderCodPlaced: 'orders',
  orderShipped: 'orders',
  orderDelivered: 'orders',
  orderCompleted: 'orders',
  orderCancelled: 'orders',
  orderIssueReported: 'orders',
  disputeAccepted: 'orders',
  disputeEscalated: 'orders',
  disputeRefunded: 'orders',
  disputeReturnSoon: 'orders',
  disputeReturnDelivered: 'orders',
  disputeReturnExpired: 'orders',
  disputeDecided: 'orders',
  disputeAppealed: 'orders',
  disputeSettled: 'orders',
  disputeRejected: 'orders',
  riskHeld: 'orders',
  riskCleared: 'orders',
  riskRejected: 'orders',
  orderChatMessage: 'orders',
  shipDeadlineSoon: 'orders',
  approveDeadlineSoon: 'orders',
  depositPaid: 'orders',
  depositAppointment: 'orders',
  depositAppointmentSoon: 'orders',
  depositDue: 'orders',
  depositForfeited: 'orders',
  reviewRequest: 'orders',
  reviewReceived: 'orders',
  reviewReply: 'orders',
  /** Yorum gizlendi: gerekçe bildirimi (DSA md. 17, ADR-0065). */
  reviewHidden: 'orders',
  /** Soru gizlendi: gerekçe bildirimi (DSA md. 17). */
  questionHidden: 'account',
  questionAnswerRemoved: 'account',
  /** Alım ilanı gizlendi: gerekçe bildirimi (DSA md. 17). */
  buyRequestHidden: 'account',
  /** İlan videosunun moderasyon kararı (ADR-0123); rette gerekçe. */
  listingVideoApproved: 'account',
  listingVideoRejected: 'account',
  withdrawalPaid: 'orders',
  withdrawalRejected: 'orders',
  invoiceIssued: 'orders',
  storeExpiring: 'orders',
  storeRenewed: 'orders',
  storeRenewalFailed: 'orders',
  storeExpired: 'orders',
  penaltyApplied: 'account',
  appealDecided: 'account',
  businessReviewed: 'account',
  /** Davet ödülü kuponu hazır (rakip 2, ADR-0120). */
  inviteReward: 'account',
  supportReplied: 'support',
  supportClosed: 'support',
} as const satisfies Record<string, NotificationCategory>;
export type NotificationType = keyof typeof NOTIFICATION_TYPES;

const channelList = z.array(z.enum(NOTIFICATION_CHANNELS));
const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const notificationsSchema = z.object({
  /**
   * Kategori başına: seçilebilir kanallar, varsayılan açık olanlar ve kullanıcının
   * kapatamadıkları (`locked`; ör. güvenlik bildirimleri).
   */
  categories: z.record(
    z.enum(NOTIFICATION_CATEGORIES),
    z.object({ available: channelList, defaults: channelList, locked: channelList }),
  ),
  /** Yeni mesaj e-postası: ileti bu kadar dakika okunmazsa gider (sohbet başına bir kez). */
  messageEmailDelayMinutes: z.number().int().min(0).max(1440),
  /** Kullanıcı başına günde en fazla SMS bildirimi (doğrulama kodları hariç). */
  smsDailyLimit: z.number().int().min(0).max(100),
  /** Sessiz saatler (market saatiyle): SMS ve push bu aralıkta ertelenir. */
  quietHours: z.object({ start: clockTime, end: clockTime }),
  /** Uygulama içi bildirimlerin saklama süresi. */
  retentionDays: z.number().int().min(7).max(365),
});

const basisPoints = z.number().int().min(0).max(10_000);
const minorAmount = z.number().int().min(0).refine(Number.isSafeInteger);

/** Ödeme kuruluşları (ADR-0030). Kod sağlayıcıdan bağımsızdır; market yalnızca seçer. */
export const PAYMENT_PROVIDERS = ['iyzico', 'paytr', 'stripeConnect', 'mangopay'] as const;
export type PaymentProviderName = (typeof PAYMENT_PROVIDERS)[number];

/**
 * Ücret kuralı (alt birim, baz puan). Satıcı komisyonu ürün tutarından alınır ve alt/üst sınırla
 * kırpılır; alıcı hizmet bedeli oran + sabittir. Kargo komisyona dahil değildir.
 */
export const feeRuleSchema = z.object({
  sellerCommissionBps: basisPoints,
  sellerCommissionMinMinor: minorAmount,
  /** `null`: üst sınır yok. */
  sellerCommissionMaxMinor: minorAmount.nullable(),
  buyerServiceFeeBps: basisPoints,
  buyerServiceFeeFixedMinor: minorAmount,
});

/** Elden teslim kodu (QR/PIN, Faz 5d): yanlış deneme sınırı; aşılınca satıcı yeni kod üretir. */
export const handoverSchema = z.object({
  maxAttempts: z.number().int().min(3).max(10),
});

/** Satıcının para çekmesi (Faz 5e, ADR-0034). */
export const payoutsSchema = z.object({
  /** En az çekim tutarı (alt birim). */
  minMinor: minorAmount,
  /** Çekim ücreti (alt birim); şimdilik sıfır. */
  feeMinor: minorAmount,
  /** Bu tutarın üstündeki çekim personel onayı bekler (alt birim). */
  reviewAboveMinor: minorAmount,
  /** Satıcının ilk çekimi personel onayı bekler. */
  reviewFirst: z.boolean(),
});

export const PAYMENT_CARDS = ['visa', 'mastercard', 'troy', 'amex'] as const;

/** Güvenli Öde (Faz 5). Kapalıyken ilan sayfasında satın alma düğmesi gösterilmez. */
export const paymentsSchema = z.object({
  enabled: z.boolean(),
  provider: z.enum(PAYMENT_PROVIDERS),
  fees: feeRuleSchema,
  /**
   * Kategori anahtarına göre istisna (ör. `vehicles`); alt kategoriler miras alır, en yakın
   * atanın kuralı geçerlidir. Verilmeyen alanlar genel kuraldan gelir.
   */
  categoryFees: z.record(z.string().min(1), feeRuleSchema.partial()),
  /**
   * Aracılı işlemde (ör. destek görevlisinin yürüttüğü hesap devri, Faz 6d) kategori
   * istisnasının üzerine yazılan kural. Yönetim panelindeki istisnalar (ADMIN, Faz 6f, ADR-0042)
   * bu tabloların üzerine yazılır.
   */
  mediatedCategoryFees: z.record(z.string().min(1), feeRuleSchema.partial()),
  handover: handoverSchema,
  /** Alt bilgide gösterilen kabul edilen kartlar. */
  cards: z.array(z.enum(PAYMENT_CARDS)).refine((c) => new Set(c).size === c.length),
  /** Sepette aynı anda en fazla ürün satırı (giydirme d2, ADR-0100). */
  cart: z.object({ maxItems: z.number().int().min(1).max(50) }),
  payouts: payoutsSchema,
  /** Günlük mutabakatın çalıştığı saat (market saatiyle). */
  reconciliationHour: z.number().int().min(0).max(23),
  timers: z.object({
    /** Ödeme sayfasında bekleme: süre dolunca sipariş düşer, ilan serbest kalır. */
    paymentMinutes: z.number().int().min(5).max(1440),
    /** Satıcı ödemeden sonra bu kadar iş günü + ek saat içinde kargolar. */
    shipBusinessDays: z.number().int().min(1).max(10),
    shipGraceHours: z.number().int().min(0).max(72),
    /** Kargolama süresi aşıldıktan bu kadar gün sonra sipariş kendiliğinden iade edilir. */
    autoRefundDays: z.number().int().min(1).max(14),
    /** Elden teslimde ödemeden bu kadar gün sonra teslim yoksa otomatik iade. */
    pickupRefundDays: z.number().int().min(1).max(30),
    /** Teslimden sonra otomatik onay (saat). */
    approveHours: z.object({
      physical: z.number().int().min(24).max(336),
      digital: z.number().int().min(1).max(168),
      /** Oyun hesabı devri: alıcı hesabı devralıp bilgileri değiştirmek için zaman ister. */
      account: z.number().int().min(24).max(336),
    }),
    /** Kargolama ve onay süresi dolmadan bu kadar saat önce bir kez hatırlatma gider. */
    reminderHours: z.number().int().min(1).max(72),
  }),
  /**
   * İşlenmiş ham ödeme bildiriminin saklama süresi (gün). Sağlayıcının yeniden deneme süresinden
   * uzun olmalı: silinen bildirim tekrar gelirse yinelenen olarak tanınmaz.
   */
  webhookRetentionDays: z.number().int().min(30).max(3650),
});

/** Anlaşmalı kargo firmaları (adapter kodu). Markette hangilerinin açık olduğu ayardadır. */
export const CARRIERS = [
  'yurtici',
  'aras',
  'mng',
  'ptt',
  'surat',
  'econt',
  'speedy',
  'boxnow',
] as const;
export type Carrier = (typeof CARRIERS)[number];

/** Paket boyut sınıfı: satıcı ilanda seçer, kargo ücreti anlaşmalı tarifeden gelir. */
export const PARCEL_SIZES = ['S', 'M', 'L'] as const;
export type ParcelSize = (typeof PARCEL_SIZES)[number];

/** Kargolu güvenli ödeme (Faz 5c, ADR-0032). */
export const shippingSchema = z.object({
  /** Satıcının seçebildiği anlaşmalı firmalar; ilki varsayılan. */
  carriers: z.array(z.enum(CARRIERS)).nonempty(),
  /** Boyut sınıfı başına anlaşmalı kargo ücreti (alt birim, KDV dahil). */
  parcelPrices: z.object({ S: minorAmount, M: minorAmount, L: minorAmount }),
  /** Kargo ofisine veya dolabına teslim (BG: Econt/Speedy ofisi, BOX NOW). */
  pointDelivery: z.object({
    enabled: z.boolean(),
    carriers: z.array(z.enum(CARRIERS)),
  }),
  /** Posta kodu biçimi (düzenli ifade) ve zorunluluğu. */
  postalCode: z.object({ pattern: z.string().min(1), required: z.boolean() }),
  /** Elle girilen takip numarasının kargo firmasından sorgulanma aralığı. */
  trackingPollMinutes: z.number().int().min(5).max(1440),
  /** İşlenmiş ham kargo bildiriminin saklama süresi (gün); gönderi hareketleri siparişte kalır. */
  webhookRetentionDays: z.number().int().min(30).max(3650),
});

export type ShippingConfig = z.infer<typeof shippingSchema>;

/**
 * Kapıda ödeme + kontrol (наложен платеж с преглед, Faz 5d, CLAUDE.md 6.3). Nakit platformdan
 * geçmez; komisyon satıcının platform cüzdanından mahsup edilir.
 */
export const cashOnDeliverySchema = z.object({
  enabled: z.boolean(),
  /** Kapıda ödeme gönderisi oluşturabilen firmalar (`shipping.carriers` içinden). */
  carriers: z.array(z.enum(CARRIERS)),
  /** Alıcı başına aynı anda açık kapıda ödemeli sipariş sınırı. */
  maxOpenPerBuyer: z.number().int().min(1).max(20),
  /** Bu süre içinde bu kadar kez teslim almayan alıcıya kapıda ödeme kapanır. */
  refusalLimit: z.number().int().min(1).max(10),
  refusalWindowDays: z.number().int().min(7).max(365),
  /** Satıcının komisyon borcu bu tutarı aşınca yeni kapıda ödemeli sipariş açılmaz (alt birim). */
  sellerDebtLimitMinor: minorAmount,
});

export type CashOnDeliveryConfig = z.infer<typeof cashOnDeliverySchema>;

/** Noter veya tapu randevusunun türü (Faz 8h). */
export const APPOINTMENT_KINDS = ['NOTARY', 'LAND_REGISTRY'] as const;
export type AppointmentKind = (typeof APPOINTMENT_KINDS)[number];

/**
 * Araç ve emlak kaporası (Faz 8h, ADR-0060). Bu kategorilerde tam tutarlı güvenli ödeme kapanır;
 * alıcı satıcının ilanda belirlediği kaporayı öder, para noter/tapu randevusu ve alıcı onayına
 * (veya `releaseHours` dolmasına) kadar kuruluşta bekler.
 */
export const depositSchema = z
  .object({
    enabled: z.boolean(),
    /** Kapora kategorileri (kategori anahtarı; alt kategoriler miras alır). */
    categories: z.array(z.string().min(1)),
    /** Kapora ilan fiyatının bu oranları arasında olur (baz puan). */
    minBps: z.number().int().min(1).max(10_000),
    maxBps: z.number().int().min(1).max(10_000),
    /** Mutlak alt ve üst sınır (alt birim). */
    minMinor: minorAmount,
    maxMinor: minorAmount,
    /** Alıcıdan alınan sabit hizmet bedeli (alt birim); satıcıdan komisyon alınmaz. */
    buyerFeeMinor: minorAmount,
    /** Kapora ödeyebilmek için alıcının en az KYC seviyesi (2: kimlik doğrulandı). */
    buyerKycLevel: z.number().int().min(0).max(3),
    /** Satıcı ödemeden sonra bu kadar gün içinde randevu girmezse kapora alıcıya iade edilir. */
    appointmentDays: z.number().int().min(1).max(30),
    /** Randevu ödemeden en geç bu kadar gün sonrasına konabilir. */
    maxAppointmentDays: z.number().int().min(1).max(90),
    /** Randevu saatinden sonra alıcı onay vermez veya sorun bildirmezse otomatik onay (saat). */
    releaseHours: z.number().int().min(24).max(336),
    /** Satıcının randevuyu değiştirebileceği en fazla sayı. */
    maxReschedules: z.number().int().min(0).max(10),
  })
  .refine((d) => d.minBps <= d.maxBps && d.minMinor <= d.maxMinor, {
    message: 'Kapora alt sınırı üst sınırdan büyük olamaz',
  })
  .refine((d) => d.appointmentDays <= d.maxAppointmentDays, {
    message: 'Randevu girme süresi en geç randevu süresini aşamaz',
  });

export type DepositConfig = z.infer<typeof depositSchema>;

/**
 * Puan ve yorumlar (Faz 8i, ADR-0061): yalnızca alıcı satıcıyı puanlar. Sipariş kapandıktan
 * sonra `windowDays` gün içinde yazılır; yazar `editHours` saat içinde (satıcı yanıtlamadan)
 * düzenler. Ortalama en az `minCount` yorumla gösterilir; satıcı başına `cacheMinutes`
 * önbellekte.
 */
/** Satıcı seviyeleri, en düşükten en yükseğe. */
export const SELLER_LEVELS = ['bronze', 'silver', 'gold', 'diamond'] as const;

const sellerLevelRuleSchema = z.object({
  level: z.enum(SELLER_LEVELS),
  /** Tamamlanmış toplam satış. */
  minSales: z.number().int().min(1).max(1_000_000),
  /** Son dönemin başarılı teslim oranı (0–1); yeterli sipariş yoksa aranmaz. */
  minSuccessRate: z.number().min(0).max(1),
  /** Ortalama puan (0–5); yeterli yorum yoksa aranmaz. */
  minRating: z.number().min(0).max(5),
});

/** Satıcı seviyeleri (ADR-0129): boş liste seviyeleri kapatır. */
export const sellerLevelsSchema = z
  .array(sellerLevelRuleSchema)
  .max(SELLER_LEVELS.length)
  .refine(
    (rules) =>
      rules.every((rule, i) => {
        const before = rules[i - 1];
        return (
          !before ||
          (SELLER_LEVELS.indexOf(rule.level) > SELLER_LEVELS.indexOf(before.level) &&
            rule.minSales > before.minSales &&
            rule.minSuccessRate >= before.minSuccessRate &&
            rule.minRating >= before.minRating)
        );
      }),
    { message: 'Basamaklar bronzdan elmasa sıralı ve her biri öncekinden zor olmalı' },
  );

export const reviewsSchema = z.object({
  enabled: z.boolean(),
  windowDays: z.number().int().min(1).max(365),
  editHours: z
    .number()
    .int()
    .min(0)
    .max(24 * 30),
  minCount: z.number().int().min(1).max(100),
  commentMax: z.number().int().min(10).max(1000),
  replyMax: z.number().int().min(10).max(500),
  /** Bir yoruma eklenebilen en çok fotoğraf (ADR-0137); 0: kapalı. */
  photosMax: z.number().int().min(0).max(10),
  cacheMinutes: z.number().int().min(1).max(1440),
});

export type ReviewsConfig = z.infer<typeof reviewsSchema>;

/**
 * İlanda herkese açık soru ve cevap (giydirme e3, ADR-0108). Hesap dakikada `perMinute`, günde
 * `perDay` soru sorar; aynı ilanda cevap bekleyen en çok `maxOpenPerListing` sorusu olur.
 */
export const questionsSchema = z.object({
  enabled: z.boolean(),
  textMax: z.number().int().min(20).max(500),
  answerMax: z.number().int().min(20).max(1000),
  perMinute: z.number().int().min(1).max(60),
  perDay: z.number().int().min(1).max(1000),
  maxOpenPerListing: z.number().int().min(1).max(20),
});

export type QuestionsConfig = z.infer<typeof questionsSchema>;

/**
 * Alım ilanı (rakip farkı 6, ADR-0134). Alıcının aynı anda en çok `maxActive`, günde en çok `perDay`
 * alım ilanı olur ve `days` gün yayında kalır. Satıcı bir alım ilanına en çok `offersPerRequest`,
 * günde toplam `offersPerDay` ilan önerir.
 */
export const buyRequestsSchema = z.object({
  enabled: z.boolean(),
  days: z.number().int().min(1).max(180),
  titleMax: z.number().int().min(20).max(100),
  descriptionMax: z.number().int().min(50).max(2000),
  maxActive: z.number().int().min(1).max(100),
  perDay: z.number().int().min(1).max(100),
  offersPerRequest: z.number().int().min(1).max(20),
  offersPerDay: z.number().int().min(1).max(1000),
});

export type BuyRequestsConfig = z.infer<typeof buyRequestsSchema>;

/** Garajım ve Evim (ADR-0141): kullanıcının kendi aracı ve evi. */
export const garageSchema = z.object({
  enabled: z.boolean(),
  maxItems: z.number().int().min(1).max(50),
  /** Değer grafiğinin en uzun süresi; eskisi silinir. */
  historyWeeks: z.number().int().min(4).max(260),
  /** Son güne bu kadar gün kala hatırlatılır (büyükten küçüğe). */
  remindDays: z.array(z.number().int().min(0).max(90)).nonempty().max(5),
  /** Bir yıl sonraki değer hesabında eklenen kilometre. */
  yearlyKm: z.number().int().min(0).max(100_000),
});

/** Ev gezme randevusu (ADR-0149): satıcı saat açar, alıcı seçer. */
export const viewingsSchema = z
  .object({
    enabled: z.boolean(),
    /** Randevu alınabilen kategoriler (anahtar; alt kategoriler dahil). */
    categories: z.array(z.string()).max(20),
    slotMinutes: z.number().int().min(15).max(120),
    /** Günün ilk ve son saati. */
    firstHour: z.number().int().min(0).max(23),
    lastHour: z.number().int().min(1).max(24),
    /** Kaç gün ilerisi açılabilir. */
    daysAhead: z.number().int().min(1).max(60),
    /** Bir ilanda aynı anda açık en fazla saat. */
    maxSlots: z.number().int().min(1).max(500),
    /** Randevu en geç bu kadar saat önce alınır. */
    noticeHours: z.number().int().min(0).max(72),
    /** Alıcının aynı anda en fazla randevusu. */
    maxActive: z.number().int().min(1).max(50),
    /** Randevuya bu kadar saat kala iki tarafa hatırlatılır (büyükten küçüğe). */
    remindHours: z.array(z.number().int().min(1).max(72)).nonempty().max(5),
    noteMax: z.number().int().min(50).max(500),
  })
  .refine((v) => v.firstHour < v.lastHour, { path: ['lastHour'] });

/** Birlikte seçelim (ADR-0143): ilanları tek bağlantıda oylama. */
export const boardsSchema = z.object({
  enabled: z.boolean(),
  maxItems: z.number().int().min(2).max(20),
  /** Bağlantının süresi; dolunca liste ve oylar silinir. */
  validDays: z.number().int().min(1).max(90),
  maxPerUser: z.number().int().min(1).max(100),
  maxVoters: z.number().int().min(2).max(100),
});

/** Trend aramalar (ADR-0146): son günlerde çok kişinin yaptığı aramalar. */
export const trendingSearchesSchema = z.object({
  enabled: z.boolean(),
  windowDays: z.number().int().min(1).max(30),
  /** Bu kadar kişi aramadan gösterilmez. */
  minCount: z.number().int().min(1).max(1000),
  /** Gösterilen arama sayısı. */
  size: z.number().int().min(1).max(20),
});

/** Satıcının tatil modu (ADR-0136): en uzun tatil. */
export const sellerHolidaySchema = z.object({
  enabled: z.boolean(),
  maxDays: z.number().int().min(1).max(365),
});

/** Destek talebi konuları (Faz 8j, ADR-0062); market açık olanları seçer. */
export const SUPPORT_CATEGORIES = [
  'ACCOUNT',
  'ORDER',
  'PAYMENT',
  'LISTING',
  'TECHNICAL',
  'OTHER',
] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];

/**
 * Destek talepleri ve canlı destek (Faz 8j, ADR-0062). Görevli kullanıcının her iletisine
 * `firstResponseHours` içinde yanıt vermeli (SLA); görevli yanıtından sonra kullanıcı
 * `autoCloseDays` gün yazmazsa talep kapanır. Canlı destek penceresi yalnızca giriş yapmış
 * kullanıcıya ve çalışma saatlerinde (market saat dilimi, ISO hafta günü 1 = Pazartesi) açılır.
 */
export const supportSchema = z
  .object({
    enabled: z.boolean(),
    categories: z.array(z.enum(SUPPORT_CATEGORIES)).nonempty(),
    /** Kullanıcının aynı anda açık (kapanmamış) en çok talebi. */
    maxOpenPerUser: z.number().int().min(1).max(50),
    firstResponseHours: z
      .number()
      .int()
      .min(1)
      .max(24 * 14),
    autoCloseDays: z.number().int().min(1).max(60),
    subjectMax: z.number().int().min(20).max(120),
    messageMax: z.number().int().min(100).max(5000),
    attachments: z.object({
      /** Bir iletide en çok dosya (görsel veya PDF). */
      max: z.number().int().min(0).max(10),
      imageMaxBytes: z
        .number()
        .int()
        .min(1)
        .max(20 * 1024 * 1024),
      pdfMaxBytes: z
        .number()
        .int()
        .min(1)
        .max(20 * 1024 * 1024),
    }),
    liveChat: z.object({
      enabled: z.boolean(),
      days: z.array(z.number().int().min(1).max(7)).nonempty(),
      from: clockTime,
      to: clockTime,
    }),
  })
  .refine((c) => c.liveChat.from < c.liveChat.to, {
    message: 'Canlı destek başlangıç saati bitişten önce olmalı',
    path: ['liveChat'],
  });
export type SupportConfig = z.infer<typeof supportSchema>;

/**
 * Analitik panosu (Faz 8k, ADR-0063): çerezsiz ve onaysız ölçüm. Aktif kullanıcı yalnızca giriş
 * yapmış kullanıcılardan (HyperLogLog, kimlik saklanmaz); ilan görüntüleme toplam sayıdır.
 */
export const analyticsSchema = z
  .object({
    enabled: z.boolean(),
    /** Panoda seçilebilecek en uzun dönem (gün). */
    maxRangeDays: z.number().int().min(7).max(366),
    /** Varsayılan dönem (gün). */
    defaultRangeDays: z.number().int().min(1).max(366),
    /** Günlük özet satırlarının saklama süresi (gün); daha eskisi silinir. */
    retentionDays: z.number().int().min(90).max(3650),
  })
  .refine((c) => c.defaultRangeDays <= c.maxRangeDays, {
    message: 'Varsayılan dönem en uzun dönemi aşamaz',
    path: ['defaultRangeDays'],
  });
export type AnalyticsConfig = z.infer<typeof analyticsSchema>;

export type FeeRule = z.infer<typeof feeRuleSchema>;
export type PaymentsConfig = z.infer<typeof paymentsSchema>;

/** Dijital ürünler (Faz 6, ADR-0037). */
export const digitalSchema = z.object({
  /** Bir yüklemede en çok kod satırı. */
  maxCodesPerUpload: z.number().int().min(1).max(10_000),
  /** Bir siparişte en çok adet (anında teslimli kodlar). */
  maxQuantityPerOrder: z.number().int().min(1).max(100),
  /**
   * Ödemeden sonra satıcının teslim süresi (dakika). Anında teslimde kodlar hemen atanır; bu
   * süre yalnızca atama gecikirse alıcının iptal hakkını başlatır.
   */
  deliveryMinutes: z
    .number()
    .int()
    .min(5)
    .max(24 * 60),
  /** Teslim edilmeyen dijital siparişin otomatik iadesi (ödemeden saat). */
  autoRefundHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 14),
  /**
   * Hesap satışında satıcının kazancı tamamlanmadan sonra bu kadar gün emanette bekler
   * (hesabın geri alınmasına karşı; proje sahibinin kararı, 10.12.2026).
   */
  accountPayoutHoldDays: z.number().int().min(0).max(90),
  /** Hesap satışı yasak oyunlar (`game` seçenek değerleri; kullanım koşulları gereği). */
  accountBannedGames: z.array(z.string().min(1)),
  /**
   * Aracılı hesap devri (Faz 6e): satıcı bilgileri iletince destek görevlisinin doğrulama süresi
   * (saat); dolarsa sipariş otomatik iade edilir.
   */
  mediationVerifyHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 7),
  /**
   * Teslim süresi ve "Son teslimatlar" (giydirme e2, ADR-0107): son `windowDays` günün gerçek
   * siparişlerinden; `minOrders` altında hiç gösterilmez.
   */
  deliveryStats: z.object({
    windowDays: z.number().int().min(1).max(365),
    minOrders: z.number().int().min(1).max(100),
    cacheMinutes: z.number().int().min(1).max(1440),
  }),
  /** Elle teslimli ilanda satıcının girebileceği en çok stok. */
  maxStock: z.number().int().min(1).max(1_000_000),
  /** Elle teslim kanıtı: ekran görüntüsü sayısı ve dosya boyutu sınırı (isteğe bağlı). */
  proofs: z.object({
    max: z.number().int().min(0).max(10),
    maxBytes: z
      .number()
      .int()
      .min(100_000)
      .max(20 * 1024 * 1024),
  }),
});

export type DigitalConfig = z.infer<typeof digitalSchema>;

/**
 * Uyuşmazlık (Faz 7a, ADR-0044): satıcının yanıt süresi, "ürün gelmedi" bildiriminin
 * kargolamadan kaç gün sonra açılabileceği ve kanıt dosyası sınırları.
 */
export const disputesSchema = z.object({
  /** Satıcı bu sürede yanıt vermezse talep kabul edilmiş sayılır (tam iade). */
  sellerResponseHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 14),
  /** Kargo teslim bildirmediyse alıcı bu kadar gün sonra "ürün gelmedi" diyebilir. */
  notArrivedAfterDays: z.number().int().min(1).max(60),
  /** Satıcı iade adresiyle kabul edince alıcının ürünü kargoya vermesi için süre (gün). */
  returnShipDays: z.number().int().min(1).max(30),
  /** İade kargolama süresi dolmadan bu kadar saat önce alıcıya bir kez hatırlatma. */
  returnReminderHours: z.number().int().min(1).max(72),
  /** İade kargosu bu kadar gün hareketsiz kalırsa hakeme düşer (Faz 7c). */
  returnLostDays: z.number().int().min(1).max(30),
  /** Hakem kararına itiraz süresi (saat); para hareketi süre sonunda (Faz 7c). */
  appealHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 14),
  /** İade satıcıya teslim edilince kontrol süresi (saat); dolarsa tam iade. */
  inspectHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 14),
  evidence: z.object({
    /** Bir başvuruda (açma veya itiraz) en çok dosya. */
    max: z.number().int().min(1).max(20),
    imageMaxBytes: z
      .number()
      .int()
      .min(1)
      .max(50 * 1024 * 1024),
    videoMaxBytes: z
      .number()
      .int()
      .min(1)
      .max(500 * 1024 * 1024),
  }),
});
export type DisputesConfig = z.infer<typeof disputesSchema>;

/** Dolandırıcılık skoru sinyalleri (Faz 7d, ADR-0047). Ağırlıklar toplanır, en fazla 100. */
export const RISK_SIGNALS = [
  'NEW_BUYER_HIGH_AMOUNT',
  'NEW_SELLER_HIGH_AMOUNT',
  'SHARED_IP',
  'SHARED_DEVICE',
  'SAME_PARTY',
  'ANONYMOUS_IP',
  'PRICE_DROP',
  'DUPLICATE_PHOTO',
  'ORDER_VELOCITY',
  'LISTING_VELOCITY',
  'OFF_PLATFORM',
] as const;
export type RiskSignal = (typeof RISK_SIGNALS)[number];

const weight = z.number().int().min(0).max(100);

export const fraudSchema = z.object({
  /** Bu skordan itibaren sipariş kazancı personel onayına kadar bekler, ilan incelemeye düşer. */
  reviewScore: z.number().int().min(1).max(100),
  /** İncelenmeyen bekletme bu kadar saatten sonra kuyrukta gecikmiş görünür (otomatik bırakma yok). */
  reviewSlaHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 30),
  /** Hesap bu kadar günden yeniyse yüksek tutarlı işlem sinyal verir. */
  newAccountDays: z.number().int().min(1).max(365),
  /** Yüksek tutar eşiği (alt birim). */
  highAmountMinor: minorAmount,
  /** Paylaşılan IP/cihaz ve ihlal sayımında geriye bakılan süre (gün). */
  lookbackDays: z.number().int().min(1).max(365),
  /** Aynı IP'den bu kadar başka hesap varsa sinyal. */
  sharedIpAccounts: z.number().int().min(1).max(100),
  /** Aynı cihazdan bu kadar başka hesap varsa sinyal. */
  sharedDeviceAccounts: z.number().int().min(1).max(100),
  /** Siparişten önceki pencerede bu orandan (baz puan) büyük fiyat düşüşü sinyal verir. */
  priceDropBps: z.number().int().min(1).max(10_000),
  priceDropHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 30),
  /** Hızlı ardışık işlem: pencerede bu kadar sipariş veya yayın. */
  velocity: z.object({
    windowMinutes: z
      .number()
      .int()
      .min(1)
      .max(24 * 60),
    orders: z.number().int().min(1).max(1000),
    listings: z.number().int().min(1).max(1000),
  }),
  weights: z.object(
    Object.fromEntries(RISK_SIGNALS.map((s) => [s, weight])) as Record<RiskSignal, typeof weight>,
  ),
});
export type FraudConfig = z.infer<typeof fraudSchema>;

/**
 * Hesap yaptırımları (Faz 7e, ADR-0048): uyarı → kısıtlama → askıya alma → kalıcı kapatma.
 * Kısıtlı hesap yeni ilan yayınlayamaz ve yeni sohbet açamaz; askıya alınan veya kapatılan hesap
 * yalnızca siparişlerine, itirazlarına ve cüzdanına girebilir.
 */
export const PENALTY_LEVELS = ['WARNING', 'RESTRICTION', 'SUSPENSION', 'BAN'] as const;
export type PenaltyLevel = (typeof PENALTY_LEVELS)[number];

export const PENALTY_REASONS = [
  'OFF_PLATFORM',
  'FRAUD',
  'PROHIBITED_ITEM',
  'ILLEGAL_CONTENT',
  'IP_INFRINGEMENT',
  'HARASSMENT',
  'SPAM',
  'FAKE_ACCOUNT',
  'SELLER_PERFORMANCE',
  'OTHER',
] as const;
export type PenaltyReason = (typeof PENALTY_REASONS)[number];

/** DSA md. 16 bildirim gerekçeleri (giriş yapmadan yapılan yasa dışı içerik bildirimi). */
export const DSA_NOTICE_REASONS = [
  'ILLEGAL_PRODUCT',
  'SCAM',
  'IP_INFRINGEMENT',
  'HATE_SPEECH',
  'PERSONAL_DATA',
  'CHILD_SAFETY',
  'OTHER',
] as const;
export type DsaNoticeReason = (typeof DSA_NOTICE_REASONS)[number];

const days = (max: number) => z.number().int().min(1).max(max);

export const penaltiesSchema = z.object({
  /** Görevlinin süre girmediği kısıtlama ve askıya almanın varsayılan süresi (gün). */
  defaultDays: z.object({ RESTRICTION: days(365), SUSPENSION: days(365) }),
  /** Süreli yaptırımın en uzun süresi; daha uzunu kalıcı kapatmadır. */
  maxDays: days(3650),
  /** Önerilen seviye için geriye bakılan süre: daha eski yaptırımlar sayılmaz. */
  historyDays: days(3650),
  /** Bu gerekçelerde öneri en az askıya almadır (ağır ihlal basamak atlar). */
  severeReasons: z.array(z.enum(PENALTY_REASONS)),
  /** İtiraz süresi: DSA md. 20 en az altı ay ister. */
  appealDays: z.number().int().min(180).max(3650),
  /** Giriş yapmadan yapılan DSA bildirimi (md. 16). */
  dsaNotices: z.object({
    /** E-posta onay bağlantısının ömrü (saat). */
    verifyHours: z.number().int().min(1).max(168),
    /** Aynı e-posta adresinden günde en fazla bildirim. */
    perEmailPerDay: z.number().int().min(1).max(100),
  }),
});
export type PenaltiesConfig = z.infer<typeof penaltiesSchema>;

/** Şüpheli alan adının nereden geldiği (Faz 7f, ADR-0049). */
export const PHISHING_SOURCES = ['PERMUTATION', 'CERT_LOG', 'USER_REPORT', 'STAFF'] as const;
export type PhishingSource = (typeof PHISHING_SOURCES)[number];

export const PHISHING_STATUSES = ['NEW', 'CONFIRMED', 'DISMISSED'] as const;
export type PhishingStatus = (typeof PHISHING_STATUSES)[number];

export const TAKEDOWN_STATUSES = ['NONE', 'REQUESTED', 'DONE'] as const;
export type TakedownStatus = (typeof TAKEDOWN_STATUSES)[number];

const domainLabel = z
  .string()
  .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/)
  .max(63);

/**
 * Oltalama koruması (Faz 7f, ADR-0049): taklit alan adı taraması ve kullanıcı bildirimi.
 * Taranan resmî alan adları ortama bağlı olduğu için burada değil, `OFFICIAL_DOMAINS` ortam
 * değişkenindedir.
 */
export const phishingSchema = z.object({
  /** Taklit alan adı taramasının aralığı (saat). */
  scanHours: z.number().int().min(1).max(168),
  /** Bir taramada DNS'e sorulan en fazla aday alan adı (resmî alan adı başına). */
  maxCandidates: z.number().int().min(10).max(5000),
  /** Marka adıyla birleştirilen sözcükler ("argus-odeme"); aksansız, küçük harf. */
  keywords: z.array(domainLabel).min(1),
  /** Adayların denendiği uzantılar ("com", "com.tr"). */
  tlds: z.array(z.string().regex(/^[a-z]{2,24}(?:\.[a-z]{2,24})?$/)).min(1),
  /** Aynı IP'den günde en fazla sahte site bildirimi. */
  reportsPerIpPerDay: z.number().int().min(1).max(100),
});
export type PhishingConfig = z.infer<typeof phishingSchema>;

/** AB ülkeleri (ISO 3166-1 alfa-2): DAC7 vergi adresi bunlardan biri olmalı (ADR-0054). */
export const EU_COUNTRIES = [
  'AT',
  'BE',
  'BG',
  'CY',
  'CZ',
  'DE',
  'DK',
  'EE',
  'ES',
  'FI',
  'FR',
  'GR',
  'HR',
  'HU',
  'IE',
  'IT',
  'LT',
  'LU',
  'LV',
  'MT',
  'NL',
  'PL',
  'PT',
  'RO',
  'SE',
  'SI',
  'SK',
] as const;
export type EuCountry = (typeof EU_COUNTRIES)[number];

/**
 * Finans raporları (Faz 8c, ADR-0054). Komisyon oranları KDV dahildir: rapor kesilen komisyonu
 * net ve KDV olarak ayırır. DAC7 (AB 2021/514) yalnızca AB marketlerinde: satıcı bir takvim
 * yılında `reportable` eşiklerinden birini geçerse raporlanır; `collect` eşiğine gelince vergi
 * bilgileri istenir, eksikse para çekme bekler.
 */
/**
 * Komisyon faturası (Faz 8d, ADR-0055): satıcı başına aylık toplu fatura. Numara kesintisizdir:
 * `prefix` + (yıllıksa) yıl + `digits` haneli sıra. TR e-Arşiv biçimi `ARG2027000000001`
 * (16 karakter), BG ЗДДС biçimi 10 haneli sayı. Düzenleyen şirket bilgileri sözleşme ve tescil
 * tamamlanınca güncellenir.
 */
export const invoicingSchema = z.object({
  /** e-Fatura / e-Arşiv sağlayıcısı (adapter adı). Gerçek entegratör sözleşmeyle eklenir. */
  provider: z.enum(['dev']),
  /** Fatura kesilecek satıcılar: hepsi veya yalnızca onaylı kurumsal satıcılar. */
  recipients: z.enum(['ALL', 'BUSINESS']),
  number: z.object({
    prefix: z.string().regex(/^[A-Z]{0,3}$/),
    yearly: z.boolean(),
    digits: z.number().int().min(6).max(13),
  }),
  issuer: z.object({
    legalName: z.string().min(1).max(200),
    taxId: z.string().min(1).max(20),
    taxOffice: z.string().max(100).nullable(),
    vatNumber: z.string().max(20).nullable(),
    address: z.string().min(1).max(300),
    city: z.string().min(1).max(100),
    postalCode: z.string().max(10),
    country: z.string().regex(/^[A-Z]{2}$/),
    email: z.email(),
  }),
});
export type InvoicingConfig = z.infer<typeof invoicingSchema>;

export const financeSchema = z.object({
  vatRateBps: z.number().int().min(0).max(5000),
  invoicing: invoicingSchema,
  /** Üretilen rapor dosyalarının saklanma süresi (gün); sonra dosya silinir. */
  reportRetentionDays: z.number().int().min(1).max(90),
  dac7: z
    .object({
      reportableMinActivities: z.number().int().min(1).max(1000),
      reportableMaxConsiderationMinor: minorAmount,
      collectFromActivities: z.number().int().min(1).max(1000),
      collectFromConsiderationMinor: minorAmount,
    })
    .refine(
      (d) =>
        d.collectFromActivities <= d.reportableMinActivities &&
        d.collectFromConsiderationMinor <= d.reportableMaxConsiderationMinor,
      { message: 'Vergi bilgisi raporlama eşiğinden önce istenmeli' },
    )
    .nullable(),
});
export type FinanceConfig = z.infer<typeof financeSchema>;

/**
 * Doping ve vitrin ürünleri (Faz 8e, ADR-0056). Her ürün ilana ayrı ayrı alınır, süre seçeneği
 * ve fiyatı markete göredir. Fiyatlar KDV dahil alt birimdir (komisyonla aynı kural).
 * - `SHOWCASE`: ana sayfa vitrini
 * - `TOP`: arama sonuçlarının üstündeki "öne çıkanlar" bandı
 * - `URGENT`: "Acil" rozeti
 * - `BOLD`: kalın başlık
 * - `FRAME`: renkli çerçeve
 */
export const PROMOTION_KINDS = ['SHOWCASE', 'TOP', 'URGENT', 'BOLD', 'FRAME'] as const;
export type PromotionKind = (typeof PROMOTION_KINDS)[number];

const promotionOptionSchema = z.object({
  days: z.number().int().min(1).max(90),
  priceMinor: z.number().int().positive().refine(Number.isSafeInteger),
});

export const promotionsSchema = z.object({
  /** Satın alınabilen ürünler ve süre seçenekleri; listede olmayan ürün markette satılmaz. */
  products: z.partialRecord(
    z.enum(PROMOTION_KINDS),
    z
      .array(promotionOptionSchema)
      .nonempty()
      .max(6)
      .refine((options) => new Set(options.map((o) => o.days)).size === options.length, {
        message: 'Aynı süre bir üründe iki kez olamaz',
      }),
  ),
  /** Bir ilanda bir ürünün en çok kaç gün ileriye uzatılabileceği (üst üste alımlar dahil). */
  maxDaysAhead: z.number().int().min(1).max(365),
  /** Arama sonuçlarının üstündeki öne çıkanlar bandında en çok ilan. */
  topBandSize: z.number().int().min(1).max(12),
  /** Ana sayfa vitrinindeki ilan sayısı. */
  showcaseSize: z.number().int().min(4).max(48),
  /** Bandın ve vitrinin rastgele sırası bu kadar dakikada bir değişir (önbellek dostu). */
  rotationMinutes: z.number().int().min(1).max(1440),
});
export type PromotionsConfig = z.infer<typeof promotionsSchema>;

/**
 * Kurumsal mağaza abonelikleri (Faz 8f, ADR-0057). Plan kodu çeviri anahtarıdır
 * (`listing.stores.plans.<kod>`). Kota, kök kategori anahtarına göre aktif ilan sınırıdır
 * (yayında, incelemede ve siparişte olanlar sayılır).
 */
const storePlanSchema = z
  .object({
    code: z.string().regex(/^[a-z][a-zA-Z]{1,39}$/),
    /** Satışta mı: kapalı paket listede görünmez; abonesi kullanmaya ve yenilemeye devam eder. */
    onSale: z.boolean().default(true),
    /** Planın hitap ettiği kök kategoriler (gösterim ve kota kapsamı). */
    categories: z.array(z.string().min(1)).nonempty(),
    /** Kök kategori → aktif ilan sınırı; yalnızca ücretsiz kotası olan kategorilerde anlamlı. */
    quotas: z.record(z.string().min(1), z.number().int().min(0).max(100_000)),
    /** Peşin dönem seçenekleri (ay). */
    periods: z
      .array(
        z.object({
          months: z.number().int().min(1).max(24),
          priceMinor: z.number().int().positive().refine(Number.isSafeInteger),
        }),
      )
      .nonempty()
      .max(6)
      .refine((periods) => new Set(periods.map((p) => p.months)).size === periods.length, {
        message: 'Aynı dönem bir planda iki kez olamaz',
      })
      .meta({ mergeBy: 'months' }),
    /**
     * Abonelik ayı başına dahil doping kredisi (para birimi alt birimi, KDV dahil). Planın
     * kategorilerindeki ilanlarda harcanır; ay sonunda devretmez.
     */
    monthlyCreditMinor: z.number().int().min(0).refine(Number.isSafeInteger).default(0),
    /** Mağaza adına ilan ve mesaj yönetebilen çalışan sayısı. */
    seats: z.number().int().min(0).max(50).default(0),
  })
  .refine((plan) => Object.keys(plan.quotas).every((root) => plan.categories.includes(root)), {
    message: 'Kota yalnızca planın kategorilerinde verilebilir',
  });

export const storesSchema = z.object({
  /**
   * Mağaza planı olmayan satıcının kök kategori başına aktif ilan sınırı. Listede olmayan
   * kategoride sınır yoktur.
   */
  freeQuotas: z.record(z.string().min(1), z.number().int().min(0).max(1000)),
  plans: z
    .array(storePlanSchema)
    .max(12)
    .refine((plans) => new Set(plans.map((p) => p.code)).size === plans.length, {
      message: 'Plan kodu tekil olmalı',
    })
    // Paket adı ve açıklaması çeviri dosyasındadır: panelden yeni paket eklenemez.
    .meta({ mergeBy: 'code', closed: true }),
  /** Bitişten kaç gün önce hatırlatma gönderilir. */
  reminderDays: z.number().int().min(1).max(30),
  /** Otomatik yenileme bitişten en çok kaç gün önce denenir. */
  renewLeadDays: z.number().int().min(1).max(7),
  /** Çalışan davet kodunun geçerlilik süresi (gün). */
  inviteDays: z.number().int().min(1).max(30),
  /**
   * Mağaza sinyalleri (giydirme d1, ADR-0099): kart rozetleri ve hızlı süzgeçler. "Yüksek puanlı"
   * ortalama puanı (yeterli yorumla) bu değer ve üstü; "Hızlı teslimat" ortalama kargolama
   * (dijitalde teslim) süresi bu saat ve altı. Hesaplanır, saklanmaz; `cacheMinutes` önbellekte.
   */
  signals: z.object({
    topRatedMin: z.number().min(1).max(5),
    fastShippingHours: z.number().int().min(1).max(168),
    cacheMinutes: z.number().int().min(1).max(1440),
  }),
  /**
   * Mağaza ürününün stoğu (giydirme d3, ADR-0101): girilebilen en çok adet, bir siparişte en çok
   * adet, bir üründe en çok beden/renk seçeneği (ADR-0138) ve "Son N ürün" uyarısının başladığı
   * adet.
   */
  stock: z.object({
    max: z.number().int().min(1).max(1_000_000),
    maxQuantityPerOrder: z.number().int().min(1).max(100),
    maxVariants: z.number().int().min(1).max(200),
    lowAt: z.number().int().min(0).max(100),
  }),
  /**
   * Excel ile toplu yükleme (ADR-0139): bir dosyada en çok satır ve mağazanın en çok taslağı
   * (mağazası olmayan satıcıda `listing.maxDrafts` geçerlidir).
   */
  bulkUpload: z.object({
    maxRows: z.number().int().min(1).max(2000),
    maxDrafts: z.number().int().min(1).max(5000),
    /** Toplu güncellemede bu yüzdeden büyük fiyat değişikliği ayrıca onaylanır (ADR-0151). */
    priceWarnPercent: z.number().int().min(5).max(100),
  }),
  /** "Çok Satanlar" (giydirme d3): son bu kadar gündeki satış adedi sayılır. */
  bestSellers: z.object({ windowDays: z.number().int().min(1).max(365) }),
  /**
   * "Fiyatı Düşenler" (giydirme d3): indirim `windowDays` gün görünür; önceki fiyat, indirimden
   * önceki `referenceDays` günün en düşüğüdür ve indirilen fiyat en az `minHeldDays` gün sürmüş
   * olmalıdır. `minPercent` altındaki fark gösterilmez.
   */
  priceDrop: z.object({
    windowDays: z.number().int().min(1).max(90),
    referenceDays: z.number().int().min(30).max(180),
    minHeldDays: z.number().int().min(1).max(30),
    minPercent: z.number().int().min(1).max(50),
  }),
});
export type StoresConfig = z.infer<typeof storesSchema>;
export type StorePlan = StoresConfig['plans'][number];

/**
 * Reklam alanları (Faz 8g, ADR-0059). Yer kodları ve biçimler sabittir; hangi yerin markette
 * açık olduğu ve kime ait olduğu (doğrudan satış veya reklam ağı) yapılandırmadan gelir. Yerler
 * ayrıdır: doğrudan kampanya ağın yerini, ağ kampanyanın yerini almaz.
 */
export const AD_SLOTS = [
  'HOME_TOP',
  'HOME_LEFT',
  'HOME_RIGHT',
  'CATEGORY_TOP',
  'LISTING_SIDE',
  'SITE_POPUP',
  'DIGITAL_TOP',
  'DIGITAL_LEFT',
  'DIGITAL_RIGHT',
  'DIGITAL_POPUP',
  'DIGITAL_SQUARE_ABOVE',
  'DIGITAL_SQUARE_BELOW',
  'GAMES_SPONSORED',
] as const;
export type AdSlot = (typeof AD_SLOTS)[number];

/** Pop-up yerleri yalnızca doğrudan kampanyaya verilir (reklam ağları pop-up'ta reklamı yasaklar). */
export const AD_POPUP_SLOTS: readonly AdSlot[] = ['SITE_POPUP', 'DIGITAL_POPUP'];

/** Görsel biçimleri (px). Görsel tam bu boyutta ya da iki katı (yüksek çözünürlük) olmalı. */
export const AD_FORMATS = {
  BILLBOARD: { width: 970, height: 250 },
  LEADERBOARD: { width: 728, height: 90 },
  MOBILE_BANNER: { width: 320, height: 100 },
  MEDIUM_RECTANGLE: { width: 300, height: 250 },
  SKYSCRAPER: { width: 160, height: 600 },
  POPUP: { width: 600, height: 500 },
  /** Tüm Oyunlar duvarında oyun afişi boyunda (giydirme e1). */
  GAME_POSTER: { width: 600, height: 800 },
} as const;
export type AdFormat = keyof typeof AD_FORMATS;
export const AD_FORMAT_NAMES = Object.keys(AD_FORMATS) as AdFormat[];

/** Yerin masaüstü ve (varsa) mobil biçimi. Mobil biçim yoksa masaüstü görseli küçültülür. */
export const AD_SLOT_FORMATS: Readonly<
  Record<AdSlot, { readonly desktop: AdFormat; readonly mobile?: AdFormat }>
> = {
  HOME_TOP: { desktop: 'BILLBOARD', mobile: 'MOBILE_BANNER' },
  HOME_LEFT: { desktop: 'SKYSCRAPER' },
  HOME_RIGHT: { desktop: 'SKYSCRAPER' },
  CATEGORY_TOP: { desktop: 'LEADERBOARD', mobile: 'MOBILE_BANNER' },
  LISTING_SIDE: { desktop: 'MEDIUM_RECTANGLE' },
  SITE_POPUP: { desktop: 'POPUP', mobile: 'MEDIUM_RECTANGLE' },
  DIGITAL_TOP: { desktop: 'LEADERBOARD', mobile: 'MOBILE_BANNER' },
  DIGITAL_LEFT: { desktop: 'SKYSCRAPER' },
  DIGITAL_RIGHT: { desktop: 'SKYSCRAPER' },
  DIGITAL_POPUP: { desktop: 'POPUP', mobile: 'MEDIUM_RECTANGLE' },
  DIGITAL_SQUARE_ABOVE: { desktop: 'MEDIUM_RECTANGLE' },
  DIGITAL_SQUARE_BELOW: { desktop: 'MEDIUM_RECTANGLE' },
  GAMES_SPONSORED: { desktop: 'GAME_POSTER' },
};

export const AD_SOURCES = ['DIRECT', 'NETWORK'] as const;
export type AdSource = (typeof AD_SOURCES)[number];

export const adsSchema = z.object({
  /** Markette açık yerler ve sahipleri; listede olmayan yer gösterilmez. */
  slots: z
    .partialRecord(z.enum(AD_SLOTS), z.enum(AD_SOURCES))
    .refine((slots) => AD_POPUP_SLOTS.every((slot) => slots[slot] !== 'NETWORK'), {
      message: 'Pop-up yerleri reklam ağına verilemez',
    }),
  /** E-pin ve oyun bölümünün kök kategori anahtarı (yan bannerlar, bölüm vitrini, pop-up). */
  digitalRoot: z.string().min(1),
  /** Bir cihazda pop-up en çok bu kadar saatte bir açılır. */
  popupHours: z.number().int().min(1).max(168),
  /** Mobilde pop-up bu kadar saniye sonra açılır. */
  popupMobileDelaySeconds: z.number().int().min(0).max(30),
  /** Bölüm vitrininin üstündeki ve altındaki kare reklam sayısı. */
  squareCount: z.number().int().min(1).max(4),
  /** Aynı cihazda aynı reklamın gösterimi bu kadar dakikada bir sayılır. */
  impressionDedupeMinutes: z.number().int().min(1).max(1440),
  /** Seçim için etkin kampanyaların bellekte tutulma süresi (saniye). */
  cacheSeconds: z.number().int().min(5).max(600),
});
export type AdsConfig = z.infer<typeof adsSchema>;

/**
 * Tüm Oyunlar sayfası (giydirme e1, ADR-0106): en çok ilanı olan `popularCount` oyun "Popüler",
 * panelden son `newDays` günde eklenen oyun "Yeni" etiketi alır.
 */
export const gamesSchema = z.object({
  popularCount: z.number().int().min(1).max(48),
  newDays: z.number().int().min(1).max(180),
});
export type GamesConfig = z.infer<typeof gamesSchema>;

const heroTextSchema = z.strictObject({
  title: z.string().trim().min(3).max(70),
  body: z.string().trim().min(3).max(160),
  cta: z.string().trim().min(2).max(30),
});
export type HeroText = z.infer<typeof heroTextSchema>;

export const heroSlideSchema = z
  .strictObject({
    id: z.string().regex(/^[a-z][a-z0-9-]{1,30}$/),
    enabled: z.boolean(),
    /** Küçükten büyüğe sıralanır. */
    order: z.number().int().min(1).max(99),
    theme: z.enum(HERO_THEME_IDS),
    target: z.enum(HERO_TARGETS),
    /** `CUSTOM` hedefinin adresi: yalnızca site içi (`/tr/arama?q=bisiklet`). */
    path: z
      .string()
      .max(300)
      .regex(/^\/(?![/\\])[^\s\\]*$/)
      .nullable(),
    /** Panelde yazılan metin; boş dil hazır metni ya da marketin varsayılan dilini kullanır. */
    texts: z.strictObject({
      tr: heroTextSchema.nullable(),
      bg: heroTextSchema.nullable(),
      en: heroTextSchema.nullable(),
    }),
  })
  .refine((slide) => slide.target !== 'CUSTOM' || slide.path !== null, {
    message: 'Kendi adresine giden afişin adresi yazılmalı',
    path: ['path'],
  })
  .refine(
    (slide) => isBuiltInSlide(slide.id) || Object.values(slide.texts).some((text) => text !== null),
    { message: 'Yeni afişin en az bir dilde metni olmalı', path: ['texts'] },
  );
export type HeroSlide = z.infer<typeof heroSlideSchema>;

export const homeHeroSchema = z.strictObject({
  enabled: z.boolean(),
  /** Kendiliğinden geçiş süresi (saniye). */
  autoplaySeconds: z.number().int().min(4).max(30),
  slides: z
    .array(heroSlideSchema)
    .max(12)
    .refine((slides) => new Set(slides.map((s) => s.id)).size === slides.length, {
      message: 'Afiş kimliği tekil olmalı',
    })
    .meta({ mergeBy: 'id' }),
});
export type HomeHeroConfig = z.infer<typeof homeHeroSchema>;

/**
 * "Bu fiyat iyi mi?" göstergesi (rakip 1, ADR-0118). Eşikler benzer ilanların ortanca fiyatından
 * farktır (baz puan). `suspiciousBelowBps`: bu kadar ucuz ilanda övgü yerine uyarı gösterilir.
 */
export const priceInsightSchema = z
  .object({
    enabled: z.boolean(),
    /** Bu kadar benzer ilan yoksa gösterge çıkmaz. */
    minSample: z.number().int().min(3).max(100),
    /** Bir satıcının en çok bu kadar ilanı sayılır: tek satıcı ortancayı kaydıramaz. */
    maxPerSeller: z.number().int().min(1).max(50),
    suspiciousBelowBps: z.number().int().min(1_000).max(9_500),
    greatBelowBps: z.number().int().min(100).max(9_000),
    goodBelowBps: z.number().int().min(100).max(9_000),
    highAboveBps: z.number().int().min(100).max(20_000),
    /** Emlak endeksi: il ve ilçelerin metrekare fiyatı (rakip farkı 4, ADR-0132). */
    propertyIndex: z.object({
      enabled: z.boolean(),
      /** Bir yerin fiyatı bu kadar ilandan ve bu kadar satıcıdan azsa gösterilmez. */
      minSample: z.number().int().min(3).max(200),
      minSellers: z.number().int().min(1).max(50),
      /** Grafikteki hafta sayısı. */
      historyWeeks: z.number().int().min(8).max(156),
    }),
  })
  .refine((c) => c.goodBelowBps < c.greatBelowBps && c.greatBelowBps < c.suspiciousBelowBps, {
    message: 'Eşikler sıralı olmalı: iyi < çok iyi < şüpheli',
  });
export type PriceInsightConfig = z.infer<typeof priceInsightSchema>;

const loanTierSchema = z.object({
  /** Kademenin üst fiyatı (alt birim); son kademede null. */
  upToMinor: minorAmount.nullable(),
  /** Kredinin fiyata oranının üst sınırı (baz puan); 0: bu fiyatta kredi verilmez. */
  maxShareBps: z.number().int().min(0).max(10_000),
  maxMonths: z.number().int().min(1).max(480),
});
const loanProductSchema = z.object({
  /** Kategori anahtarları; alt kategoriler miras alır. */
  categories: z.array(z.string().min(1)),
  /** Örnek faiz oranı (baz puan); kullanıcı değiştirebilir. */
  rateBps: z.number().int().min(0).max(10_000),
  /** Faizin üstüne eklenen vergi ve fonlar (baz puan; ör. KKDF + BSMV). */
  taxBps: z.number().int().min(0).max(10_000),
  termMonths: z.array(z.number().int().min(1).max(480)).nonempty(),
  tiers: z
    .array(loanTierSchema)
    .nonempty()
    .refine(
      (tiers) =>
        tiers.every((tier, i) =>
          i === tiers.length - 1
            ? tier.upToMinor === null
            : tier.upToMinor !== null && tier.upToMinor > (tiers[i - 1]?.upToMinor ?? 0),
        ),
      { message: 'Kademeler artmalı ve yalnızca sonuncusu açık uçlu olmalı' },
    ),
});
export type LoanProduct = z.infer<typeof loanProductSchema>;

/**
 * Kredi hesaplama (rakip 1, ADR-0118): bilgi amaçlıdır, Argus kredi vermez. Oran ve sınırlar banka
 * düzenlemesiyle değişir; panelden güncellenir.
 */
export const loanSchema = z.object({
  enabled: z.boolean(),
  /** Oranın dönemi: Türkiye'de aylık, Bulgaristan'da yıllık söylenir. */
  rateUnit: z.enum(['MONTHLY', 'YEARLY']),
  vehicle: loanProductSchema,
  property: loanProductSchema,
});
export type LoanConfig = z.infer<typeof loanSchema>;

/** Artan kademeler: yalnızca sonuncusu açık uçlu (`upTo: null`). */
const ascending = (rows: readonly { readonly upTo: number | null }[]) =>
  rows.every((row, i) =>
    i === rows.length - 1
      ? row.upTo === null
      : row.upTo !== null && row.upTo > (rows[i - 1]?.upTo ?? -1),
  );
const ASCENDING = { message: 'Kademeler artmalı ve yalnızca sonuncusu açık uçlu olmalı' };
const upTo = z.number().int().min(0).nullable();
const runningFuelSchema = z.object({
  /** Litrenin ya da kWh'nin fiyatı (alt birim). */
  unitMinor: minorAmount,
  /** 100 km'de tipik tüketim, onda bir birim (70 = 7,0). */
  per100Tenths: z.number().int().min(1).max(1_000),
  /** Taşıt vergisinin bu yakıtta alınan payı (baz puan). */
  taxShareBps: z.number().int().min(0).max(10_000),
});

/**
 * Aracın aylık maliyeti (ADR-0147): örnek fiyat ve tarifeler. Resmî tarife değişince panelden
 * güncellenir; ilan sayfasında tahmin olduğu yazar.
 */
export const runningCostSchema = z.object({
  enabled: z.boolean(),
  /** Kategori anahtarları; alt kategoriler miras alır. */
  categories: z.array(z.string().min(1)),
  yearlyKm: z.number().int().min(1_000).max(100_000),
  /** Motor hacmi yazılmamış ilanda varsayılan (cc). */
  typicalCc: z.number().int().min(500).max(5_000),
  fuels: z.object({
    petrol: runningFuelSchema,
    diesel: runningFuelSchema,
    lpg: runningFuelSchema,
    hybrid: runningFuelSchema,
    electric: runningFuelSchema,
  }),
  tax: z.object({
    /** Türkiye'de motor hacmi, Bulgaristan'da güç. */
    basis: z.enum(['ENGINE_CC', 'POWER_KW']),
    /** Açıksa kademenin tutarı birim (kW) başınadır. */
    perUnit: z.boolean(),
    tiers: z
      .array(z.object({ upTo, yearlyMinor: minorAmount }))
      .nonempty()
      .refine(ascending, ASCENDING),
    ages: z
      .array(z.object({ upTo, factorBps: z.number().int().min(0).max(50_000) }))
      .nonempty()
      .refine(ascending, ASCENDING),
  }),
  insuranceMinor: minorAmount,
  /** Kaskonun araç değerine oranı (baz puan). */
  cascoBps: z.number().int().min(0).max(2_000),
  maintenance: z.object({
    yearlyMinor: minorAmount,
    /** Aracın her yaşında artan pay (%). */
    agePercent: z.number().int().min(0).max(100),
  }),
  /** Muayenenin bir yıla düşen payı; винетка (0: yok). */
  inspectionMinor: minorAmount,
  vignetteMinor: minorAmount,
});
export type RunningCostConfig = z.infer<typeof runningCostSchema>;

/** Kuponlar (rakip 2, ADR-0119). Mağaza kuponunu satıcı, Argus kuponunu komisyon karşılar. */
export const couponsSchema = z.object({
  enabled: z.boolean(),
  /** Mağazanın aynı anda açık tutabileceği kupon. */
  maxActivePerStore: z.number().int().min(1).max(100),
  /** Mağaza kuponu ürün fiyatının en çok bu payı (baz puan). */
  maxStoreShareBps: z.number().int().min(100).max(9_000),
  /** Kuponun en uzun süresi (gün). */
  maxDays: z.number().int().min(1).max(365),
  /** Kişiye özel kupon iptalden dönünce en az bu kadar gün daha geçerlidir. */
  returnDays: z.number().int().min(1).max(90),
});
export type CouponsConfig = z.infer<typeof couponsSchema>;

/** Çoklu alım indirimi (ADR-0144): mağaza ayarlar ("3 al 2 öde", "3 ve üstü %15"), satıcı karşılar. */
export const multiBuySchema = z.object({
  enabled: z.boolean(),
  /** Mağazanın aynı anda açık tutabileceği kampanya. */
  maxActivePerStore: z.number().int().min(1).max(20),
  /** Kampanyada istenebilecek en çok ürün adedi. */
  maxQuantity: z.number().int().min(2).max(50),
  /** İndirim, kampanyaya giren ürünlerin fiyatının en çok bu payı (baz puan). */
  maxShareBps: z.number().int().min(100).max(9_000),
  /** Kampanyanın en uzun süresi (gün). */
  maxDays: z.number().int().min(1).max(365),
});
export type MultiBuyConfig = z.infer<typeof multiBuySchema>;

/** Arkadaşını davet et (rakip 2, ADR-0120): ödül iki tarafa kişiye özel Argus kuponudur. */
export const invitesSchema = z.object({
  enabled: z.boolean(),
  rewardMinor: minorAmount,
  minBasketMinor: minorAmount,
  /** Ödül kuponunun geçerlilik süresi (gün). */
  validDays: z.number().int().min(1).max(365),
  /** Davet edilenin ilk siparişi tamamlandıktan sonra beklenen süre (iade süresi, gün). */
  delayDays: z.number().int().min(0).max(90),
  /** Davet edenin 30 günde alabileceği en çok ödül. */
  monthlyLimit: z.number().int().min(1).max(1_000),
});
export type InvitesConfig = z.infer<typeof invitesSchema>;

/** Haftalık bülten (rakip 3a, ADR-0122): yalnızca kampanya izni açık üyelere. */
export const newsletterSchema = z.object({
  enabled: z.boolean(),
  /** Gönderim günü, ISO: 1 = Pazartesi, 7 = Pazar (marketin saat diliminde). */
  weekday: z.number().int().min(1).max(7),
  /** Gece kimseye e-posta gitmez. */
  hour: z.number().int().min(8).max(20),
  /** Bölüm başına en çok ürün. */
  maxItems: z.number().int().min(2).max(12),
  /** İçerik bundan azsa o hafta bülten gönderilmez. */
  minItems: z.number().int().min(1).max(20),
});
export type NewsletterConfig = z.infer<typeof newsletterSchema>;

/** Alt bilgide görünen sosyal hesaplar ve adreslerinin alan adları. */
export const SOCIAL_LINKS = {
  instagram: ['instagram.com'],
  facebook: ['facebook.com'],
  x: ['x.com', 'twitter.com'],
  youtube: ['youtube.com'],
  tiktok: ['tiktok.com'],
  linkedin: ['linkedin.com'],
} as const;
export type SocialLink = keyof typeof SOCIAL_LINKS;

/** Boş (hesap yok) ya da o platformun https adresi. */
const socialUrl = (name: SocialLink) =>
  z
    .string()
    .max(200)
    .refine((value) => {
      if (value === '') return true;
      const hosts: readonly string[] = SOCIAL_LINKS[name];
      const pattern = hosts.map((host) => host.replace('.', '\\.')).join('|');
      const hostname = new RegExp(`^(www\\.)?(${pattern})$`);
      return z.url({ protocol: /^https$/, hostname }).safeParse(value).success;
    }, 'Platformun https adresi olmalı');

/**
 * Şirket bilgileri (göze çarpanlar 4, ADR-0127): iletişim sayfasında ve alt bilgide. Boş alan
 * gösterilmez; e-ticaret mevzuatı yayından önce doldurulmasını ister (panelden).
 */
export const companySchema = z.object({
  legalName: z.string().max(200),
  address: z.string().max(300),
  /** TR MERSİS, BG ЕИК. */
  registryNumber: z.string().max(40),
  /** TR vergi dairesi ve no, BG ДДС no. */
  taxNumber: z.string().max(80),
  email: z
    .string()
    .max(120)
    .refine((value) => value === '' || z.email().safeParse(value).success, 'Geçersiz e-posta'),
  phone: z.string().max(30),
  social: z.object({
    instagram: socialUrl('instagram'),
    facebook: socialUrl('facebook'),
    x: socialUrl('x'),
    youtube: socialUrl('youtube'),
    tiktok: socialUrl('tiktok'),
    linkedin: socialUrl('linkedin'),
  }),
});
export type CompanyConfig = z.infer<typeof companySchema>;

/** Google / Apple ile giriş (rakip 3a, ADR-0121): giriş sayfasındaki düğmeler, bu sırayla. */
export const socialLoginSchema = z.object({
  providers: z.array(z.enum(SOCIAL_PROVIDERS)).refine((p) => new Set(p).size === p.length),
});
export type SocialLoginConfig = z.infer<typeof socialLoginSchema>;

export const marketConfigSchema = z
  .object({
    code: marketSchema,
    currency: currencySchema,
    defaultLocale: localeSchema,
    supportedLocales: z.array(localeSchema).nonempty(),
    timeZone: z.string().min(1),
    /**
     * Resmî tatiller (market saatiyle `YYYY-MM-DD`): iş günü hesabı bu günleri atlar (kargolama
     * süresi). Dini bayramlar her yıl değiştiği için liste yıllık güncellenir (panelden).
     */
    holidays: z
      .array(z.iso.date())
      .max(100)
      .refine((days) => new Set(days).size === days.length, {
        message: 'Aynı gün iki kez olamaz',
      }),
    phoneCountryCode: z.string().regex(/^\+\d{1,3}$/),
    /** Telefon numarası doğrulamasında kullanılan ülke (ISO 3166-1 alfa-2). */
    phoneRegion: z.string().regex(/^[A-Z]{2}$/),
    ibanCountryCode: z.string().regex(/^[A-Z]{2}$/),
    /** Kişi kimlik numarası türü: TR → TCKN (11 hane), BG → ЕГН (10 hane). */
    nationalIdType: z.enum(['TCKN', 'EGN']),
    /** Kurumsal vergi / sicil numarası türleri: TR → VKN veya (şahıs şirketi) TCKN, BG → ЕИК. */
    businessIdTypes: z.array(z.enum(['VKN', 'TCKN', 'EIK'])).nonempty(),
    /** Kimlik doğrulama (satış, para çekme) için alt yaş sınırı. */
    minAge: z.number().int().min(16).max(21),
    /**
     * Yasal metinlerin tohum sürümleri (Faz 9a, ADR-0066). Güncel sürüm veritabanındaki son
     * yayımdır; bu tarih yalnızca ilk metin yüklenirken ve metin yokken rıza kaydında kullanılır.
     */
    legalDocuments: z.object({
      TERMS: legalVersion,
      PRIVACY_NOTICE: legalVersion,
      MARKETING_CONSENT: legalVersion,
      COOKIE_POLICY: legalVersion,
      DISTANCE_SALES: legalVersion,
      PROHIBITED_ITEMS: legalVersion,
    }),
    /** Hesap silme talebinden sonra kişisel verilerin anonimleştirilmesine kadar geçen süre. */
    accountDeletionGraceDays: z.number().int().min(0).max(90),
    /** Veri dışa aktarma dosyasının indirme bağlantısı ömrü (S3 imzası en fazla 7 gün). */
    dataExportLinkDays: z.number().int().min(1).max(7),
    /** "Yeni üye" rozetinin gösterildiği süre. */
    newMemberDays: z.number().int().min(0).max(365),
    /**
     * Satıcı mağaza sayfasının istatistikleri (Faz 6h, ADR-0043): son `windowDays` günde açılan
     * siparişlerden; oran ve süreler en az `minOrders` siparişle gösterilir. Sonuç satıcı başına
     * `cacheMinutes` önbellekte.
     */
    storeStats: z.object({
      windowDays: z.number().int().min(7).max(365),
      minOrders: z.number().int().min(1).max(100),
      cacheMinutes: z.number().int().min(1).max(1440),
    }),
    sellerLevels: sellerLevelsSchema,
    trustWeights: trustWeightsSchema,
    listing: listingRulesSchema,
    payments: paymentsSchema,
    shipping: shippingSchema,
    cashOnDelivery: cashOnDeliverySchema,
    deposit: depositSchema,
    reviews: reviewsSchema,
    questions: questionsSchema,
    buyRequests: buyRequestsSchema,
    sellerHoliday: sellerHolidaySchema,
    garage: garageSchema,
    boards: boardsSchema,
    viewings: viewingsSchema,
    trendingSearches: trendingSearchesSchema,
    support: supportSchema,
    analytics: analyticsSchema,
    messaging: messagingSchema,
    notifications: notificationsSchema,
    digital: digitalSchema,
    disputes: disputesSchema,
    fraud: fraudSchema,
    penalties: penaltiesSchema,
    phishing: phishingSchema,
    finance: financeSchema,
    promotions: promotionsSchema,
    stores: storesSchema,
    ads: adsSchema,
    games: gamesSchema,
    homeHero: homeHeroSchema,
    priceInsight: priceInsightSchema,
    loan: loanSchema,
    runningCost: runningCostSchema,
    coupons: couponsSchema,
    multiBuy: multiBuySchema,
    invites: invitesSchema,
    newsletter: newsletterSchema,
    company: companySchema,
    socialLogin: socialLoginSchema,
  })
  .refine(
    (c) =>
      Object.values(c.notifications.categories).every(
        (n) =>
          n.defaults.every((ch) => n.available.includes(ch)) &&
          n.locked.every((ch) => n.defaults.includes(ch)),
      ),
    {
      message: 'Bildirim varsayılanları seçilebilir kanallarda, kilitliler varsayılanlarda olmalı',
      path: ['notifications'],
    },
  )
  .refine(
    (c) =>
      c.shipping.pointDelivery.carriers.every((carrier) => c.shipping.carriers.includes(carrier)),
    { message: 'Teslim noktası firmaları açık firmalar arasında olmalı', path: ['shipping'] },
  )
  .refine(
    (c) => c.cashOnDelivery.carriers.every((carrier) => c.shipping.carriers.includes(carrier)),
    {
      message: 'Kapıda ödeme firmaları açık firmalar arasında olmalı',
      path: ['cashOnDelivery'],
    },
  )
  .refine((c) => c.supportedLocales.includes(c.defaultLocale), {
    message: 'defaultLocale, supportedLocales içinde olmalı',
    path: ['defaultLocale'],
  })
  .refine(
    (c) =>
      c.trustWeights.emailVerified +
        c.trustWeights.phoneVerified +
        c.trustWeights.identityVerified +
        c.trustWeights.bankAccount +
        c.trustWeights.business +
        c.trustWeights.twoFactor +
        c.trustWeights.accountAgeMax <=
      100,
    { message: "Güven puanı ağırlıklarının toplamı 100'ü geçemez", path: ['trustWeights'] },
  )
  .refine(
    (c) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: c.timeZone });
        return true;
      } catch {
        return false;
      }
    },
    { message: 'Geçersiz IANA saat dilimi', path: ['timeZone'] },
  );

export type MarketConfigInput = z.input<typeof marketConfigSchema>;
export type MarketConfig = z.output<typeof marketConfigSchema>;
export type SellerLevelRule = z.output<typeof sellerLevelRuleSchema>;
export type TrustWeights = z.output<typeof trustWeightsSchema>;
export type ListingRules = z.output<typeof listingRulesSchema>;
