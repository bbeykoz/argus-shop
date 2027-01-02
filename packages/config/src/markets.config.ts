import type { HomeHeroConfig, MarketConfigInput } from './schema.js';

/** Hazır afişlerin metni çeviri dosyasındadır (`web.hero.slides`). */
const NO_TEXTS = { tr: null, bg: null, en: null };
const HERO_SLIDES: HomeHeroConfig['slides'] = [
  { id: 'deals', theme: 'rose', target: 'PRICE_DROPS' } as const,
  { id: 'classifieds', theme: 'ember', target: 'CLASSIFIEDS' } as const,
  { id: 'games', theme: 'violet', target: 'GAMES' } as const,
  { id: 'sell', theme: 'forest', target: 'SELL' } as const,
  { id: 'safety', theme: 'ocean', target: 'SAFETY' } as const,
].map((slide, i) => ({ ...slide, enabled: true, order: i + 1, path: null, texts: NO_TEXTS }));

/** Şirket kurulunca panelden doldurulur; boş alan sitede gösterilmez. */
const NO_COMPANY = {
  legalName: '',
  address: '',
  registryNumber: '',
  taxNumber: '',
  email: '',
  phone: '',
  social: { instagram: '', facebook: '', x: '', youtube: '', tiktok: '', linkedin: '' },
};

/**
 * Market'e özgü ayarlar. Uygulama kodu bu değerleri doğrudan kullanmaz; `getMarketConfig()`
 * üzerinden, şemayla doğrulanmış hâliyle okur. Faz 8'de bu tablo veritabanına ve admin
 * panelindeki market seçiciye taşınacak (bkz. docs/adr/0002-market-ve-locale-modeli.md).
 *
 * Alan adları burada tutulmaz: ortama göre değiştiği için `MARKET_HOSTS` ortam değişkeninden
 * okunur.
 */
export const MARKETS_CONFIG = {
  TR: {
    code: 'TR',
    currency: 'TRY',
    defaultLocale: 'tr',
    supportedLocales: ['tr', 'en', 'bg'],
    timeZone: 'Europe/Istanbul',
    /**
     * 2027 resmî tatilleri: ulusal bayramlar, Ramazan (9–11 Mart) ve Kurban (16–19 Mayıs)
     * Bayramı. Arife ve 28 Ekim yarım gün: iş günü sayılır. Diyanet takvimiyle doğrulanmalı.
     */
    holidays: [
      '2027-01-01',
      '2027-03-09',
      '2027-03-10',
      '2027-03-11',
      '2027-04-23',
      '2027-05-01',
      '2027-05-16',
      '2027-05-17',
      '2027-05-18',
      '2027-05-19',
      '2027-07-15',
      '2027-08-30',
      '2027-10-29',
    ],
    phoneCountryCode: '+90',
    phoneRegion: 'TR',
    ibanCountryCode: 'TR',
    nationalIdType: 'TCKN',
    businessIdTypes: ['VKN', 'TCKN'],
    minAge: 18,
    legalDocuments: {
      TERMS: '2026-12-07',
      PRIVACY_NOTICE: '2026-12-07',
      MARKETING_CONSENT: '2026-12-07',
      COOKIE_POLICY: '2026-12-18',
      DISTANCE_SALES: '2026-12-18',
      PROHIBITED_ITEMS: '2026-12-18',
    },
    accountDeletionGraceDays: 30,
    dataExportLinkDays: 7,
    newMemberDays: 30,
    // Proje sahibinin kararı (10.12.2026): son 90 gün, en az 5 sipariş.
    storeStats: { windowDays: 90, minOrders: 5, cacheMinutes: 15 },
    sellerLevels: [
      { level: 'bronze', minSales: 5, minSuccessRate: 0.8, minRating: 0 },
      { level: 'silver', minSales: 25, minSuccessRate: 0.9, minRating: 4 },
      { level: 'gold', minSales: 100, minSuccessRate: 0.95, minRating: 4.3 },
      { level: 'diamond', minSales: 500, minSuccessRate: 0.97, minRating: 4.5 },
    ],
    trustWeights: {
      emailVerified: 10,
      phoneVerified: 15,
      identityVerified: 25,
      bankAccount: 10,
      business: 10,
      twoFactor: 10,
      accountAgePerMonth: 2,
      accountAgeMax: 20,
      ratingPenaltyMax: 20,
    },
    listing: {
      durationDays: 30,
      renewWindowDays: 7,
      expiredRenewDays: 30,
      priceDropBadgeDays: 14,
      weeklyDeals: { enabled: true, days: 7, minPercent: 10 },
      maxDrafts: 20,
      maxPriceMinor: 1_000_000_000_000,
      photos: {
        max: 20,
        maxBytes: 15 * 1024 * 1024,
        minByType: { PHYSICAL: 1, VEHICLE: 1, REAL_ESTATE: 1 },
      },
      video: { enabled: true, maxSeconds: 60, maxBytes: 50 * 1024 * 1024, perDay: 10 },
      photoSearch: { enabled: true },
      reviewMode: 'auto',
      reportThreshold: 3,
      maxFavoriteLists: 20,
      maxSavedSearches: 50,
    },
    // Ödeme sağlayıcısı entegrasyonu Faz 5'te; o zamana kadar satın alma düğmesi gizli.
    payments: {
      // Web'de açık (5f). Üretimde geliştirme sağlayıcısı ALLOW_DEV_PROVIDERS olmadan çalışmaz.
      enabled: true,
      provider: 'iyzico',
      // Proje sahibinin kararı (09.12.2026): satıcıdan %5, alıcıdan ek ücret yok.
      fees: {
        sellerCommissionBps: 500,
        sellerCommissionMinMinor: 500,
        sellerCommissionMaxMinor: null,
        buyerServiceFeeBps: 0,
        buyerServiceFeeFixedMinor: 0,
      },
      // Proje sahibinin kararı (09.12.2026): hesap satışı aracısız %6, aracılı %10.
      categoryFees: { 'digital.gameAccount': { sellerCommissionBps: 600 } },
      mediatedCategoryFees: { 'digital.gameAccount': { sellerCommissionBps: 1_000 } },
      handover: { maxAttempts: 5 },
      cards: ['visa', 'mastercard', 'troy'],
      cart: { maxItems: 20 },
      // Proje sahibinin kararı (09.12.2026): en az 100 ₺, ücretsiz; büyük tutar ve ilk çekim elle.
      payouts: { minMinor: 10_000, feeMinor: 0, reviewAboveMinor: 2_500_000, reviewFirst: true },
      reconciliationHour: 4,
      timers: {
        paymentMinutes: 30,
        shipBusinessDays: 2,
        shipGraceHours: 24,
        autoRefundDays: 2,
        // Proje sahibinin kararı (09.12.2026): elden teslimde 7 gün, sonra otomatik iade.
        pickupRefundDays: 7,
        // Hesap devri 48 saat (proje sahibinin kararı, 10.12.2026).
        approveHours: { physical: 72, digital: 24, account: 48 },
        reminderHours: 24,
      },
      webhookRetentionDays: 90,
    },
    shipping: {
      // Anlaşmalı tarife sözleşmeyle gelecek; şimdilik yer tutucu fiyatlar (KDV dahil).
      carriers: ['yurtici', 'aras', 'mng', 'ptt', 'surat'],
      parcelPrices: { S: 7_990, M: 11_990, L: 17_990 },
      pointDelivery: { enabled: false, carriers: [] },
      postalCode: { pattern: '^\\d{5}$', required: false },
      trackingPollMinutes: 60,
      webhookRetentionDays: 90,
    },
    // Kapıda ödeme yalnızca Bulgaristan'da (CLAUDE.md 6.3).
    cashOnDelivery: {
      enabled: false,
      carriers: [],
      maxOpenPerBuyer: 3,
      refusalLimit: 2,
      refusalWindowDays: 90,
      sellerDebtLimitMinor: 0,
    },
    // Araç ve emlak kaporası (Faz 8h): proje sahibinin kararları (12.12.2026).
    // Destek talepleri ve canlı destek (Faz 8j): proje sahibinin kararları (17.12.2026).
    support: {
      enabled: true,
      categories: ['ACCOUNT', 'ORDER', 'PAYMENT', 'LISTING', 'TECHNICAL', 'OTHER'],
      maxOpenPerUser: 5,
      firstResponseHours: 24,
      autoCloseDays: 7,
      subjectMax: 120,
      messageMax: 5000,
      attachments: { max: 5, imageMaxBytes: 10 * 1024 * 1024, pdfMaxBytes: 10 * 1024 * 1024 },
      liveChat: { enabled: true, days: [1, 2, 3, 4, 5], from: '09:00', to: '18:00' },
    },
    // Analitik panosu (Faz 8k): proje sahibinin kararları (17.12.2026).
    analytics: { enabled: true, maxRangeDays: 90, defaultRangeDays: 30, retentionDays: 730 },
    reviews: {
      enabled: true,
      windowDays: 30,
      editHours: 48,
      minCount: 3,
      commentMax: 1000,
      replyMax: 500,
      photosMax: 4,
      cacheMinutes: 15,
    },
    // Soru-Cevap (giydirme e3): mesajlaşma gibi telefon doğrulaması ister.
    questions: {
      enabled: true,
      textMax: 300,
      answerMax: 500,
      perMinute: 3,
      perDay: 40,
      maxOpenPerListing: 3,
    },
    // Alım ilanı (rakip farkı 6): alıcı ne aradığını yazar, satıcı ilanını önerir.
    buyRequests: {
      enabled: true,
      days: 30,
      titleMax: 80,
      descriptionMax: 600,
      maxActive: 10,
      perDay: 5,
      offersPerRequest: 3,
      offersPerDay: 50,
    },
    // Tatil modu (ADR-0136): satıcı dönüş gününü seçer, ilanları o güne kadar satılmaz.
    sellerHoliday: { enabled: true, maxDays: 60 },
    // Garajım ve Evim (ADR-0141): değer haftalık kaydedilir, son günler hatırlatılır.
    garage: {
      enabled: true,
      maxItems: 10,
      historyWeeks: 104,
      remindDays: [30, 7, 1],
      yearlyKm: 15_000,
    },
    // Ev gezme randevusu (ADR-0149): saatler marketin saat diliminde.
    viewings: {
      enabled: true,
      categories: ['realEstate'],
      slotMinutes: 30,
      firstHour: 9,
      lastHour: 21,
      daysAhead: 21,
      maxSlots: 80,
      noticeHours: 2,
      maxActive: 5,
      remindHours: [24, 2],
      noteMax: 300,
    },
    // Birlikte seçelim (ADR-0143): ilanlar tek bağlantıda oylanır, süresi dolunca silinir.
    boards: { enabled: true, maxItems: 10, validDays: 30, maxPerUser: 20, maxVoters: 20 },
    // Trend aramalar (ADR-0146): kişi bilgisi olmadan gün gün sayılır.
    trendingSearches: { enabled: true, windowDays: 7, minCount: 5, size: 8 },
    deposit: {
      enabled: true,
      categories: ['vehicles', 'realEstate'],
      minBps: 100,
      maxBps: 1_000,
      minMinor: 100_000,
      maxMinor: 25_000_000,
      buyerFeeMinor: 25_000,
      buyerKycLevel: 2,
      appointmentDays: 14,
      maxAppointmentDays: 30,
      releaseHours: 72,
      maxReschedules: 2,
    },
    messaging: {
      minKycLevel: 1,
      newConversationsPerHour: 30,
      offerHours: 48,
      // Favorilere özel fiyat (ADR-0130): %5–50 indirim, bir gün geçerli, üç günde bir.
      favoriteOffer: {
        enabled: true,
        hours: 24,
        cooldownHours: 72,
        minDiscountBps: 500,
        maxDiscountBps: 5000,
        referenceDays: 30,
      },
      // Telefon uyarı bandı çıkarır ama ihlal sayılmaz: elden satışta numara paylaşımı olağan.
      fraud: {
        strikeKinds: ['iban', 'paymentLink', 'messenger', 'email', 'social'],
        strikeWindowDays: 7,
        restrictAfter: 5,
        restrictHours: 72,
      },
    },
    notifications: {
      categories: {
        // Yeni mesaj uygulama içinde gelen kutusu rozetiyle görünür; zil listesine girmez.
        messages: { available: ['email', 'push'], defaults: ['email', 'push'], locked: [] },
        offers: {
          available: ['inApp', 'email', 'sms', 'push'],
          defaults: ['inApp', 'email', 'push'],
          locked: [],
        },
        // İlana gelen soru ve satıcının cevabı (giydirme e3).
        questions: {
          available: ['inApp', 'email', 'push'],
          defaults: ['inApp', 'email', 'push'],
          locked: [],
        },
        priceDrops: {
          available: ['inApp', 'email', 'push'],
          defaults: ['inApp', 'email'],
          locked: [],
        },
        savedSearches: {
          available: ['inApp', 'email', 'push'],
          defaults: ['inApp', 'email'],
          locked: [],
        },
        // Takip edilen mağazaların yeni ilanları (giydirme d1): günlük özet.
        storeFollows: {
          available: ['inApp', 'email', 'push'],
          defaults: ['inApp', 'push'],
          locked: [],
        },
        // Garajdaki araç ve evin son günleri (ADR-0141).
        garage: {
          available: ['inApp', 'email', 'push'],
          defaults: ['inApp', 'email', 'push'],
          locked: [],
        },
        // Ev gezme randevusu (ADR-0149).
        viewings: {
          available: ['inApp', 'email', 'push'],
          defaults: ['inApp', 'email', 'push'],
          locked: [],
        },
        // Güvenlik e-postaları (yeni giriş, şifre değişti) her zaman gider.
        security: {
          available: ['inApp', 'email'],
          defaults: ['inApp', 'email'],
          locked: ['inApp', 'email'],
        },
        // Sipariş ve cüzdan bildirimleri (Faz 5g): uygulama içi ve e-posta kapatılamaz.
        orders: {
          available: ['inApp', 'email', 'sms', 'push'],
          defaults: ['inApp', 'email', 'push'],
          locked: ['inApp', 'email'],
        },
        // Yaptırım ve itiraz kararları (Faz 7e): DSA gerekçe bildirimi kapatılamaz.
        account: {
          available: ['inApp', 'email'],
          defaults: ['inApp', 'email'],
          locked: ['inApp', 'email'],
        },
        // Destek talebi yanıtı ve kapanışı (Faz 8j): uygulama içi kapatılamaz.
        support: {
          available: ['inApp', 'email', 'push'],
          defaults: ['inApp', 'email', 'push'],
          locked: ['inApp'],
        },
      },
      messageEmailDelayMinutes: 15,
      smsDailyLimit: 5,
      quietHours: { start: '22:00', end: '08:00' },
      retentionDays: 90,
    },
    // Proje sahibinin kararı (09.12.2026): siparişte 1–10 adet.
    // Proje sahibinin kararı (09.12.2026): teslim 1 saat, teslim edilmezse 24 saatte iade.
    digital: {
      maxCodesPerUpload: 1000,
      maxQuantityPerOrder: 10,
      deliveryMinutes: 60,
      autoRefundHours: 24,
      maxStock: 100_000,
      accountPayoutHoldDays: 14,
      // Başlangıçta boş; oyunlar hukuki incelemeyle eklenir (proje sahibinin kararı, 10.12.2026).
      accountBannedGames: [],
      // Proje sahibinin kararı (10.12.2026): destek doğrulaması için ayrı süre.
      mediationVerifyHours: 24,
      deliveryStats: { windowDays: 30, minOrders: 3, cacheMinutes: 5 },
      // Proje sahibinin kararı (09.12.2026): teslim notu zorunlu, ekran görüntüsü isteğe bağlı.
      proofs: { max: 5, maxBytes: 10 * 1024 * 1024 },
    },
    // Proje sahibinin kararları (10.12.2026): satıcı 48 saatte yanıt vermezse talep kabul
    // edilmiş sayılır; "ürün gelmedi"de kanıt isteğe bağlı, diğer sebeplerde zorunlu.
    disputes: {
      sellerResponseHours: 48,
      notArrivedAfterDays: 7,
      // Proje sahibinin kararları (10.12.2026): alıcı 5 günde kargoya vermezse satıcı lehine
      // kapanır; satıcı teslimden sonra 48 saatte kontrol etmezse tam iade.
      returnShipDays: 5,
      returnReminderHours: 24,
      inspectHours: 48,
      // Proje sahibinin kararları (10.12.2026): 3 gün hareketsiz iade hakeme düşer; karara
      // 48 saat içinde bir kez itiraz.
      returnLostDays: 3,
      appealHours: 48,
      evidence: { max: 10, imageMaxBytes: 10 * 1024 * 1024, videoMaxBytes: 100 * 1024 * 1024 },
    },
    fraud: {
      // Proje sahibinin kararları (10.12.2026): yüksek skorda ödeme alınır, kazanç RISK
      // görevlisinin onayına kadar bekler (otomatik bırakma yok); ilan moderasyona düşer.
      reviewScore: 60,
      reviewSlaHours: 72,
      newAccountDays: 7,
      highAmountMinor: 1_000_000, // 10.000 TL
      lookbackDays: 30,
      sharedIpAccounts: 3,
      sharedDeviceAccounts: 2,
      priceDropBps: 3000,
      priceDropHours: 48,
      velocity: { windowMinutes: 60, orders: 5, listings: 10 },
      weights: {
        NEW_BUYER_HIGH_AMOUNT: 25,
        NEW_SELLER_HIGH_AMOUNT: 30,
        SHARED_IP: 15,
        SHARED_DEVICE: 25,
        SAME_PARTY: 40,
        ANONYMOUS_IP: 20,
        PRICE_DROP: 20,
        DUPLICATE_PHOTO: 30,
        ORDER_VELOCITY: 20,
        LISTING_VELOCITY: 20,
        OFF_PLATFORM: 15,
      },
    },
    penalties: {
      // Proje sahibinin kararları (10.12.2026): görevli seviyeyi seçer, sistem geçmişe göre
      // önerir; ağır ihlalde basamak atlanır. İtiraz DSA gereği altı ay açık.
      defaultDays: { RESTRICTION: 7, SUSPENSION: 30 },
      maxDays: 365,
      historyDays: 365,
      severeReasons: ['FRAUD', 'ILLEGAL_CONTENT', 'FAKE_ACCOUNT'],
      appealDays: 180,
      dsaNotices: { verifyHours: 24, perEmailPerDay: 5 },
    },
    phishing: {
      // Proje sahibinin kararları (11.12.2026): permütasyon + DNS, sertifika kayıtları,
      // kullanıcı bildirimi ve personel girişi; inceleme RISK rolünde.
      scanHours: 24,
      maxCandidates: 600,
      keywords: ['odeme', 'guvenli', 'guvenliodeme', 'pay', 'secure', 'destek', 'giris', 'login'],
      tlds: ['com', 'com.tr', 'net', 'org', 'net.tr', 'info', 'online', 'site', 'shop', 'xyz'],
      reportsPerIpPerDay: 10,
    },
    finance: {
      // Proje sahibinin kararı (11.12.2026): komisyon oranları KDV dahil; KDV %20.
      vatRateBps: 2_000,
      // Aylık toplu komisyon faturası (proje sahibinin kararı, 11.12.2026); e-Arşiv numara
      // biçimi. Şirket bilgileri yer tutucu: tescil ve entegratör sözleşmesiyle güncellenecek.
      invoicing: {
        provider: 'dev',
        recipients: 'ALL',
        number: { prefix: 'ARG', yearly: true, digits: 9 },
        issuer: {
          legalName: 'Argus Elektronik Ticaret A.Ş. (yer tutucu)',
          taxId: '0000000000',
          taxOffice: 'Yer tutucu VD',
          vatNumber: null,
          address: 'Yer tutucu adres',
          city: 'İstanbul',
          postalCode: '34000',
          country: 'TR',
          email: 'fatura@argus.example',
        },
      },
      reportRetentionDays: 30,
      // DAC7 AB direktifidir; Türkiye'de uygulanmaz.
      dac7: null,
    },
    // Doping ve vitrin (Faz 8e). Fiyatlar KDV dahil yer tutucudur; satış ekibi belirleyecek.
    promotions: {
      products: {
        SHOWCASE: [
          { days: 7, priceMinor: 249_00 },
          { days: 14, priceMinor: 449_00 },
          { days: 30, priceMinor: 849_00 },
        ],
        TOP: [
          { days: 7, priceMinor: 199_00 },
          { days: 14, priceMinor: 349_00 },
          { days: 30, priceMinor: 649_00 },
        ],
        URGENT: [
          { days: 7, priceMinor: 79_00 },
          { days: 14, priceMinor: 139_00 },
        ],
        BOLD: [
          { days: 7, priceMinor: 49_00 },
          { days: 14, priceMinor: 89_00 },
        ],
        FRAME: [
          { days: 7, priceMinor: 59_00 },
          { days: 14, priceMinor: 99_00 },
        ],
      },
      maxDaysAhead: 90,
      topBandSize: 4,
      showcaseSize: 8,
      rotationMinutes: 10,
    },
    // Kurumsal mağaza abonelikleri (Faz 8f). Fiyatlar KDV dahil yer tutucudur.
    stores: {
      // Planı olmayan satıcıya vasıta ve emlakta aktif ilan sınırı; diğer kategoriler sınırsız.
      freeQuotas: { vehicles: 3, realEstate: 3 },
      plans: [
        {
          code: 'gallery',
          categories: ['vehicles'],
          quotas: { vehicles: 100 },
          monthlyCreditMinor: 500_00,
          seats: 5,
          periods: [
            { months: 1, priceMinor: 1_499_00 },
            { months: 3, priceMinor: 3_999_00 },
            { months: 12, priceMinor: 14_999_00 },
          ],
        },
        {
          code: 'realEstateOffice',
          categories: ['realEstate'],
          quotas: { realEstate: 200 },
          monthlyCreditMinor: 500_00,
          seats: 5,
          periods: [
            { months: 1, priceMinor: 1_299_00 },
            { months: 3, priceMinor: 3_499_00 },
            { months: 12, priceMinor: 12_999_00 },
          ],
        },
        {
          code: 'epinDealer',
          categories: ['digital'],
          quotas: {},
          monthlyCreditMinor: 250_00,
          seats: 3,
          periods: [
            { months: 1, priceMinor: 999_00 },
            { months: 3, priceMinor: 2_699_00 },
            { months: 12, priceMinor: 9_999_00 },
          ],
        },
        {
          // Mağazalar dünyası: giyim, ev, elektronik, kozmetik, süpermarket (giydirme d5).
          code: 'retail',
          categories: ['fashion', 'secondHand', 'cosmetics', 'supermarket'],
          quotas: {},
          monthlyCreditMinor: 250_00,
          seats: 3,
          periods: [
            { months: 1, priceMinor: 999_00 },
            { months: 3, priceMinor: 2_699_00 },
            { months: 12, priceMinor: 9_999_00 },
          ],
        },
      ],
      reminderDays: 7,
      renewLeadDays: 1,
      inviteDays: 7,
      signals: { topRatedMin: 4.5, fastShippingHours: 24, cacheMinutes: 15 },
      stock: { max: 10_000, maxQuantityPerOrder: 10, maxVariants: 60, lowAt: 5 },
      bulkUpload: { maxRows: 500, maxDrafts: 500, priceWarnPercent: 50 },
      bestSellers: { windowDays: 90 },
      priceDrop: { windowDays: 14, referenceDays: 30, minHeldDays: 7, minPercent: 5 },
    },
    ads: {
      slots: {
        HOME_TOP: 'DIRECT',
        HOME_LEFT: 'DIRECT',
        HOME_RIGHT: 'DIRECT',
        CATEGORY_TOP: 'DIRECT',
        LISTING_SIDE: 'NETWORK',
        SITE_POPUP: 'DIRECT',
        DIGITAL_TOP: 'DIRECT',
        DIGITAL_LEFT: 'NETWORK',
        DIGITAL_RIGHT: 'NETWORK',
        DIGITAL_POPUP: 'DIRECT',
        // DIGITAL_SQUARE_ABOVE ve DIGITAL_SQUARE_BELOW kapalı: bölümde reklam çok yer tutuyordu.
        GAMES_SPONSORED: 'DIRECT',
      },
      digitalRoot: 'digital',
      popupHours: 24,
      popupMobileDelaySeconds: 3,
      squareCount: 3,
      impressionDedupeMinutes: 60,
      cacheSeconds: 60,
    },
    games: { popularCount: 12, newDays: 30 },
    homeHero: { enabled: true, autoplaySeconds: 7, slides: HERO_SLIDES },
    priceInsight: {
      enabled: true,
      minSample: 5,
      maxPerSeller: 3,
      suspiciousBelowBps: 4_500,
      greatBelowBps: 1_500,
      goodBelowBps: 500,
      highAboveBps: 1_000,
      propertyIndex: { enabled: true, minSample: 5, minSellers: 3, historyWeeks: 52 },
    },
    // Örnek oranlar: 12.2026 banka karşılaştırmaları. Araçta KKDF %15 + BSMV %15; konutta yok.
    // Kademeler BDDK kararlarına göredir (araç 03.2025, konut 29.01.2026, enerji sınıfı A-B
    // olmayan konut). Araçta ara kademeler yayından önce resmî karardan doğrulanmalı.
    loan: {
      enabled: true,
      rateUnit: 'MONTHLY',
      vehicle: {
        categories: [
          'vehicles.cars',
          'vehicles.suv',
          'vehicles.electric',
          'vehicles.vans',
          'vehicles.motorcycles',
        ],
        rateBps: 349,
        taxBps: 3_000,
        termMonths: [12, 24, 36, 48],
        tiers: [
          { upToMinor: 250_000_000, maxShareBps: 7_000, maxMonths: 48 },
          { upToMinor: 450_000_000, maxShareBps: 5_000, maxMonths: 36 },
          { upToMinor: 600_000_000, maxShareBps: 3_000, maxMonths: 24 },
          { upToMinor: 750_000_000, maxShareBps: 2_000, maxMonths: 12 },
          { upToMinor: null, maxShareBps: 0, maxMonths: 12 },
        ],
      },
      property: {
        categories: ['realEstate.housing.sale', 'realEstate.projects'],
        rateBps: 284,
        taxBps: 0,
        termMonths: [60, 120, 180, 240],
        tiers: [
          { upToMinor: 500_000_000, maxShareBps: 7_000, maxMonths: 240 },
          { upToMinor: 700_000_000, maxShareBps: 6_000, maxMonths: 240 },
          { upToMinor: 1_000_000_000, maxShareBps: 5_000, maxMonths: 240 },
          { upToMinor: 2_000_000_000, maxShareBps: 3_000, maxMonths: 240 },
          { upToMinor: null, maxShareBps: 2_000, maxMonths: 240 },
        ],
      },
    },
    // Aracın aylık maliyeti (ADR-0147): Aralık 2026 fiyatlarıyla örnek tutarlar.
    runningCost: {
      enabled: true,
      categories: [
        'vehicles.cars',
        'vehicles.suv',
        'vehicles.electric',
        'vehicles.vans',
        'vehicles.classic',
      ],
      yearlyKm: 15_000,
      typicalCc: 1_500,
      fuels: {
        petrol: { unitMinor: 7_740, per100Tenths: 70, taxShareBps: 10_000 },
        diesel: { unitMinor: 8_920, per100Tenths: 58, taxShareBps: 10_000 },
        lpg: { unitMinor: 4_650, per100Tenths: 95, taxShareBps: 10_000 },
        hybrid: { unitMinor: 7_740, per100Tenths: 50, taxShareBps: 10_000 },
        electric: { unitMinor: 900, per100Tenths: 170, taxShareBps: 2_500 },
      },
      // Motorlu taşıtlar vergisi, 1–3 yaş; yaşlı araçta pay azalır.
      tax: {
        basis: 'ENGINE_CC',
        perUnit: false,
        tiers: [
          { upTo: 1_300, yearlyMinor: 735_000 },
          { upTo: 1_600, yearlyMinor: 1_280_000 },
          { upTo: 1_800, yearlyMinor: 2_489_000 },
          { upTo: 2_000, yearlyMinor: 3_922_000 },
          { upTo: 2_500, yearlyMinor: 5_880_000 },
          { upTo: null, yearlyMinor: 9_000_000 },
        ],
        ages: [
          { upTo: 3, factorBps: 10_000 },
          { upTo: 6, factorBps: 7_500 },
          { upTo: 11, factorBps: 4_400 },
          { upTo: 15, factorBps: 3_000 },
          { upTo: null, factorBps: 1_100 },
        ],
      },
      insuranceMinor: 1_990_000,
      cascoBps: 250,
      maintenance: { yearlyMinor: 2_400_000, agePercent: 5 },
      inspectionMinor: 170_000,
      vignetteMinor: 0,
    },
    socialLogin: { providers: ['google', 'apple'] },
    coupons: {
      enabled: true,
      maxActivePerStore: 10,
      maxStoreShareBps: 7_000,
      maxDays: 90,
      returnDays: 14,
    },
    // En yüksek pay %50: "2 al 1 öde" açılabilir, "3 al 1 öde" açılamaz.
    multiBuy: {
      enabled: true,
      maxActivePerStore: 3,
      maxQuantity: 10,
      maxShareBps: 5_000,
      maxDays: 90,
    },
    // Ödül, en az sepette %5 komisyonla karşılanır.
    invites: {
      enabled: true,
      rewardMinor: 5_000,
      minBasketMinor: 100_000,
      validDays: 60,
      delayDays: 14,
      monthlyLimit: 10,
    },
    // Kapalı gelir; panelden önizlenip açılır. Perşembe 10.00.
    newsletter: { enabled: false, weekday: 4, hour: 10, maxItems: 6, minItems: 4 },
    company: NO_COMPANY,
  },
  BG: {
    code: 'BG',
    currency: 'EUR',
    defaultLocale: 'bg',
    // BG marketinde Türkçe arayüz tam desteklenir (CLAUDE.md 6.2).
    supportedLocales: ['bg', 'tr', 'en'],
    timeZone: 'Europe/Sofia',
    /**
     * 2027 resmî tatilleri (Kodeks na truda md. 154): Paskalya 30 Nisan–3 Mayıs; hafta sonuna
     * düşen 1 Mayıs 4 Mayıs'a, 25–26 Aralık 27–28 Aralık'a kayar. Bakanlar Kurulu takvimiyle
     * doğrulanmalı.
     */
    holidays: [
      '2027-01-01',
      '2027-03-03',
      '2027-04-30',
      '2027-05-01',
      '2027-05-02',
      '2027-05-03',
      '2027-05-04',
      '2027-05-06',
      '2027-05-24',
      '2027-09-06',
      '2027-09-22',
      '2027-12-24',
      '2027-12-25',
      '2027-12-26',
      '2027-12-27',
      '2027-12-28',
    ],
    phoneCountryCode: '+359',
    phoneRegion: 'BG',
    ibanCountryCode: 'BG',
    nationalIdType: 'EGN',
    businessIdTypes: ['EIK'],
    minAge: 18,
    legalDocuments: {
      TERMS: '2026-12-07',
      PRIVACY_NOTICE: '2026-12-07',
      MARKETING_CONSENT: '2026-12-07',
      COOKIE_POLICY: '2026-12-18',
      DISTANCE_SALES: '2026-12-18',
      PROHIBITED_ITEMS: '2026-12-18',
    },
    accountDeletionGraceDays: 30,
    dataExportLinkDays: 7,
    newMemberDays: 30,
    // Proje sahibinin kararı (10.12.2026): son 90 gün, en az 5 sipariş.
    storeStats: { windowDays: 90, minOrders: 5, cacheMinutes: 15 },
    sellerLevels: [
      { level: 'bronze', minSales: 5, minSuccessRate: 0.8, minRating: 0 },
      { level: 'silver', minSales: 25, minSuccessRate: 0.9, minRating: 4 },
      { level: 'gold', minSales: 100, minSuccessRate: 0.95, minRating: 4.3 },
      { level: 'diamond', minSales: 500, minSuccessRate: 0.97, minRating: 4.5 },
    ],
    trustWeights: {
      emailVerified: 10,
      phoneVerified: 15,
      identityVerified: 25,
      bankAccount: 10,
      business: 10,
      twoFactor: 10,
      accountAgePerMonth: 2,
      accountAgeMax: 20,
      ratingPenaltyMax: 20,
    },
    listing: {
      durationDays: 30,
      renewWindowDays: 7,
      expiredRenewDays: 30,
      priceDropBadgeDays: 14,
      weeklyDeals: { enabled: true, days: 7, minPercent: 10 },
      maxDrafts: 20,
      maxPriceMinor: 100_000_000_000,
      photos: {
        max: 20,
        maxBytes: 15 * 1024 * 1024,
        minByType: { PHYSICAL: 1, VEHICLE: 1, REAL_ESTATE: 1 },
      },
      video: { enabled: true, maxSeconds: 60, maxBytes: 50 * 1024 * 1024, perDay: 10 },
      photoSearch: { enabled: true },
      reviewMode: 'auto',
      reportThreshold: 3,
      maxFavoriteLists: 20,
      maxSavedSearches: 50,
    },
    // Ödeme sağlayıcısı entegrasyonu Faz 5'te; o zamana kadar satın alma düğmesi gizli.
    payments: {
      // Web'de açık (5f). Üretimde geliştirme sağlayıcısı ALLOW_DEV_PROVIDERS olmadan çalışmaz.
      enabled: true,
      provider: 'stripeConnect',
      // Proje sahibinin kararı (09.12.2026): satıcıdan %5, alıcıdan ek ücret yok.
      fees: {
        sellerCommissionBps: 500,
        sellerCommissionMinMinor: 50,
        sellerCommissionMaxMinor: null,
        buyerServiceFeeBps: 0,
        buyerServiceFeeFixedMinor: 0,
      },
      // Proje sahibinin kararı (09.12.2026): hesap satışı aracısız %6, aracılı %10.
      categoryFees: { 'digital.gameAccount': { sellerCommissionBps: 600 } },
      mediatedCategoryFees: { 'digital.gameAccount': { sellerCommissionBps: 1_000 } },
      handover: { maxAttempts: 5 },
      cards: ['visa', 'mastercard'],
      cart: { maxItems: 20 },
      // Proje sahibinin kararı (09.12.2026): en az 10 €, ücretsiz; büyük tutar ve ilk çekim elle.
      payouts: { minMinor: 1_000, feeMinor: 0, reviewAboveMinor: 100_000, reviewFirst: true },
      reconciliationHour: 4,
      timers: {
        paymentMinutes: 30,
        shipBusinessDays: 2,
        shipGraceHours: 24,
        autoRefundDays: 2,
        // Proje sahibinin kararı (09.12.2026): elden teslimde 7 gün, sonra otomatik iade.
        pickupRefundDays: 7,
        // Hesap devri 48 saat (proje sahibinin kararı, 10.12.2026).
        approveHours: { physical: 72, digital: 24, account: 48 },
        reminderHours: 24,
      },
      webhookRetentionDays: 90,
    },
    shipping: {
      // Anlaşmalı tarife sözleşmeyle gelecek; şimdilik yer tutucu fiyatlar (KDV dahil).
      carriers: ['econt', 'speedy', 'boxnow'],
      parcelPrices: { S: 450, M: 650, L: 950 },
      // Bulgaristan'da ofise veya kargo dolabına teslim yaygın (CLAUDE.md 6.4).
      pointDelivery: { enabled: true, carriers: ['econt', 'speedy', 'boxnow'] },
      postalCode: { pattern: '^\\d{4}$', required: true },
      trackingPollMinutes: 60,
      webhookRetentionDays: 90,
    },
    // Proje sahibinin kararı (09.12.2026): alıcı başına 3 açık sipariş, 90 günde 2 ret sınırı.
    cashOnDelivery: {
      enabled: true,
      carriers: ['econt', 'speedy'],
      maxOpenPerBuyer: 3,
      refusalLimit: 2,
      refusalWindowDays: 90,
      sellerDebtLimitMinor: 5_000,
    },
    // Araç ve emlak kaporası (Faz 8h): proje sahibinin kararları (12.12.2026).
    // Destek talepleri ve canlı destek (Faz 8j): proje sahibinin kararları (17.12.2026).
    support: {
      enabled: true,
      categories: ['ACCOUNT', 'ORDER', 'PAYMENT', 'LISTING', 'TECHNICAL', 'OTHER'],
      maxOpenPerUser: 5,
      firstResponseHours: 24,
      autoCloseDays: 7,
      subjectMax: 120,
      messageMax: 5000,
      attachments: { max: 5, imageMaxBytes: 10 * 1024 * 1024, pdfMaxBytes: 10 * 1024 * 1024 },
      liveChat: { enabled: true, days: [1, 2, 3, 4, 5], from: '09:00', to: '18:00' },
    },
    // Analitik panosu (Faz 8k): proje sahibinin kararları (17.12.2026).
    analytics: { enabled: true, maxRangeDays: 90, defaultRangeDays: 30, retentionDays: 730 },
    reviews: {
      enabled: true,
      windowDays: 30,
      editHours: 48,
      minCount: 3,
      commentMax: 1000,
      replyMax: 500,
      photosMax: 4,
      cacheMinutes: 15,
    },
    // Soru-Cevap (giydirme e3): mesajlaşma gibi telefon doğrulaması ister.
    questions: {
      enabled: true,
      textMax: 300,
      answerMax: 500,
      perMinute: 3,
      perDay: 40,
      maxOpenPerListing: 3,
    },
    // Alım ilanı (rakip farkı 6): alıcı ne aradığını yazar, satıcı ilanını önerir.
    buyRequests: {
      enabled: true,
      days: 30,
      titleMax: 80,
      descriptionMax: 600,
      maxActive: 10,
      perDay: 5,
      offersPerRequest: 3,
      offersPerDay: 50,
    },
    // Tatil modu (ADR-0136): satıcı dönüş gününü seçer, ilanları o güne kadar satılmaz.
    sellerHoliday: { enabled: true, maxDays: 60 },
    // Garajım ve Evim (ADR-0141): değer haftalık kaydedilir, son günler hatırlatılır.
    garage: {
      enabled: true,
      maxItems: 10,
      historyWeeks: 104,
      remindDays: [30, 7, 1],
      yearlyKm: 15_000,
    },
    // Ev gezme randevusu (ADR-0149): saatler marketin saat diliminde.
    viewings: {
      enabled: true,
      categories: ['realEstate'],
      slotMinutes: 30,
      firstHour: 9,
      lastHour: 21,
      daysAhead: 21,
      maxSlots: 80,
      noticeHours: 2,
      maxActive: 5,
      remindHours: [24, 2],
      noteMax: 300,
    },
    // Birlikte seçelim (ADR-0143): ilanlar tek bağlantıda oylanır, süresi dolunca silinir.
    boards: { enabled: true, maxItems: 10, validDays: 30, maxPerUser: 20, maxVoters: 20 },
    // Trend aramalar (ADR-0146): kişi bilgisi olmadan gün gün sayılır.
    trendingSearches: { enabled: true, windowDays: 7, minCount: 5, size: 8 },
    deposit: {
      enabled: true,
      categories: ['vehicles', 'realEstate'],
      minBps: 100,
      maxBps: 1_000,
      minMinor: 5_000,
      maxMinor: 1_250_000,
      buyerFeeMinor: 1_500,
      buyerKycLevel: 2,
      appointmentDays: 14,
      maxAppointmentDays: 30,
      releaseHours: 72,
      maxReschedules: 2,
    },
    messaging: {
      minKycLevel: 1,
      newConversationsPerHour: 30,
      offerHours: 48,
      // Favorilere özel fiyat (ADR-0130): %5–50 indirim, bir gün geçerli, üç günde bir.
      favoriteOffer: {
        enabled: true,
        hours: 24,
        cooldownHours: 72,
        minDiscountBps: 500,
        maxDiscountBps: 5000,
        referenceDays: 30,
      },
      // Telefon uyarı bandı çıkarır ama ihlal sayılmaz: elden satışta numara paylaşımı olağan.
      fraud: {
        strikeKinds: ['iban', 'paymentLink', 'messenger', 'email', 'social'],
        strikeWindowDays: 7,
        restrictAfter: 5,
        restrictHours: 72,
      },
    },
    notifications: {
      categories: {
        // Yeni mesaj uygulama içinde gelen kutusu rozetiyle görünür; zil listesine girmez.
        messages: { available: ['email', 'push'], defaults: ['email', 'push'], locked: [] },
        offers: {
          available: ['inApp', 'email', 'sms', 'push'],
          defaults: ['inApp', 'email', 'push'],
          locked: [],
        },
        // İlana gelen soru ve satıcının cevabı (giydirme e3).
        questions: {
          available: ['inApp', 'email', 'push'],
          defaults: ['inApp', 'email', 'push'],
          locked: [],
        },
        priceDrops: {
          available: ['inApp', 'email', 'push'],
          defaults: ['inApp', 'email'],
          locked: [],
        },
        savedSearches: {
          available: ['inApp', 'email', 'push'],
          defaults: ['inApp', 'email'],
          locked: [],
        },
        // Takip edilen mağazaların yeni ilanları (giydirme d1): günlük özet.
        storeFollows: {
          available: ['inApp', 'email', 'push'],
          defaults: ['inApp', 'push'],
          locked: [],
        },
        // Garajdaki araç ve evin son günleri (ADR-0141).
        garage: {
          available: ['inApp', 'email', 'push'],
          defaults: ['inApp', 'email', 'push'],
          locked: [],
        },
        // Ev gezme randevusu (ADR-0149).
        viewings: {
          available: ['inApp', 'email', 'push'],
          defaults: ['inApp', 'email', 'push'],
          locked: [],
        },
        // Güvenlik e-postaları (yeni giriş, şifre değişti) her zaman gider.
        security: {
          available: ['inApp', 'email'],
          defaults: ['inApp', 'email'],
          locked: ['inApp', 'email'],
        },
        // Sipariş ve cüzdan bildirimleri (Faz 5g): uygulama içi ve e-posta kapatılamaz.
        orders: {
          available: ['inApp', 'email', 'sms', 'push'],
          defaults: ['inApp', 'email', 'push'],
          locked: ['inApp', 'email'],
        },
        // Yaptırım ve itiraz kararları (Faz 7e): DSA gerekçe bildirimi kapatılamaz.
        account: {
          available: ['inApp', 'email'],
          defaults: ['inApp', 'email'],
          locked: ['inApp', 'email'],
        },
        // Destek talebi yanıtı ve kapanışı (Faz 8j): uygulama içi kapatılamaz.
        support: {
          available: ['inApp', 'email', 'push'],
          defaults: ['inApp', 'email', 'push'],
          locked: ['inApp'],
        },
      },
      messageEmailDelayMinutes: 15,
      smsDailyLimit: 5,
      quietHours: { start: '22:00', end: '08:00' },
      retentionDays: 90,
    },
    // Proje sahibinin kararı (09.12.2026): siparişte 1–10 adet.
    // Proje sahibinin kararı (09.12.2026): teslim 1 saat, teslim edilmezse 24 saatte iade.
    digital: {
      maxCodesPerUpload: 1000,
      maxQuantityPerOrder: 10,
      deliveryMinutes: 60,
      autoRefundHours: 24,
      maxStock: 100_000,
      accountPayoutHoldDays: 14,
      // Başlangıçta boş; oyunlar hukuki incelemeyle eklenir (proje sahibinin kararı, 10.12.2026).
      accountBannedGames: [],
      // Proje sahibinin kararı (10.12.2026): destek doğrulaması için ayrı süre.
      mediationVerifyHours: 24,
      deliveryStats: { windowDays: 30, minOrders: 3, cacheMinutes: 5 },
      // Proje sahibinin kararı (09.12.2026): teslim notu zorunlu, ekran görüntüsü isteğe bağlı.
      proofs: { max: 5, maxBytes: 10 * 1024 * 1024 },
    },
    // Proje sahibinin kararları (10.12.2026): satıcı 48 saatte yanıt vermezse talep kabul
    // edilmiş sayılır; "ürün gelmedi"de kanıt isteğe bağlı, diğer sebeplerde zorunlu.
    disputes: {
      sellerResponseHours: 48,
      notArrivedAfterDays: 7,
      // Proje sahibinin kararları (10.12.2026): alıcı 5 günde kargoya vermezse satıcı lehine
      // kapanır; satıcı teslimden sonra 48 saatte kontrol etmezse tam iade.
      returnShipDays: 5,
      returnReminderHours: 24,
      inspectHours: 48,
      // Proje sahibinin kararları (10.12.2026): 3 gün hareketsiz iade hakeme düşer; karara
      // 48 saat içinde bir kez itiraz.
      returnLostDays: 3,
      appealHours: 48,
      evidence: { max: 10, imageMaxBytes: 10 * 1024 * 1024, videoMaxBytes: 100 * 1024 * 1024 },
    },
    fraud: {
      // Proje sahibinin kararları (10.12.2026): yüksek skorda ödeme alınır, kazanç RISK
      // görevlisinin onayına kadar bekler (otomatik bırakma yok); ilan moderasyona düşer.
      reviewScore: 60,
      reviewSlaHours: 72,
      newAccountDays: 7,
      highAmountMinor: 50_000, // 500 €
      lookbackDays: 30,
      sharedIpAccounts: 3,
      sharedDeviceAccounts: 2,
      priceDropBps: 3000,
      priceDropHours: 48,
      velocity: { windowMinutes: 60, orders: 5, listings: 10 },
      weights: {
        NEW_BUYER_HIGH_AMOUNT: 25,
        NEW_SELLER_HIGH_AMOUNT: 30,
        SHARED_IP: 15,
        SHARED_DEVICE: 25,
        SAME_PARTY: 40,
        ANONYMOUS_IP: 20,
        PRICE_DROP: 20,
        DUPLICATE_PHOTO: 30,
        ORDER_VELOCITY: 20,
        LISTING_VELOCITY: 20,
        OFF_PLATFORM: 15,
      },
    },
    penalties: {
      // Proje sahibinin kararları (10.12.2026): görevli seviyeyi seçer, sistem geçmişe göre
      // önerir; ağır ihlalde basamak atlanır. İtiraz DSA gereği altı ay açık.
      defaultDays: { RESTRICTION: 7, SUSPENSION: 30 },
      maxDays: 365,
      historyDays: 365,
      severeReasons: ['FRAUD', 'ILLEGAL_CONTENT', 'FAKE_ACCOUNT'],
      appealDays: 180,
      dsaNotices: { verifyHours: 24, perEmailPerDay: 5 },
    },
    phishing: {
      // Proje sahibinin kararları (11.12.2026): TR ile aynı kaynaklar ve RISK incelemesi.
      scanHours: 24,
      maxCandidates: 600,
      keywords: ['plashtane', 'plateno', 'sigurno', 'pay', 'secure', 'login', 'vhod', 'support'],
      tlds: ['com', 'bg', 'eu', 'net', 'org', 'info', 'online', 'site', 'shop', 'xyz'],
      reportsPerIpPerDay: 10,
    },
    finance: {
      // Bulgaristan'da standart ДДС %20 (CLAUDE.md 6.5); komisyon oranları KDV dahil.
      vatRateBps: 2_000,
      // ЗДДС чл. 78: 10 haneli kesintisiz numara. BG'de zorunlu e-fatura yok; PDF faturanın
      // kendisidir. Şirket bilgileri yer tutucu.
      invoicing: {
        provider: 'dev',
        recipients: 'ALL',
        number: { prefix: '', yearly: false, digits: 10 },
        issuer: {
          legalName: 'Argus Marketplace EOOD (yer tutucu)',
          taxId: '000000000',
          taxOffice: null,
          vatNumber: 'BG000000000',
          address: 'Yer tutucu adres',
          city: 'София',
          postalCode: '1000',
          country: 'BG',
          email: 'invoices@argus.example',
        },
      },
      reportRetentionDays: 30,
      // DAC7 (Directive (EU) 2021/514): 30 satış veya 2.000 € üstü raporlanır. Vergi bilgileri
      // eşikten önce istenir (proje sahibinin kararı, 11.12.2026).
      dac7: {
        reportableMinActivities: 30,
        reportableMaxConsiderationMinor: 200_000,
        collectFromActivities: 25,
        collectFromConsiderationMinor: 150_000,
      },
    },
    // Doping ve vitrin (Faz 8e). Fiyatlar ДДС dahil yer tutucudur.
    promotions: {
      products: {
        SHOWCASE: [
          { days: 7, priceMinor: 9_90 },
          { days: 14, priceMinor: 17_90 },
          { days: 30, priceMinor: 32_90 },
        ],
        TOP: [
          { days: 7, priceMinor: 7_90 },
          { days: 14, priceMinor: 13_90 },
          { days: 30, priceMinor: 24_90 },
        ],
        URGENT: [
          { days: 7, priceMinor: 2_90 },
          { days: 14, priceMinor: 4_90 },
        ],
        BOLD: [
          { days: 7, priceMinor: 1_90 },
          { days: 14, priceMinor: 3_40 },
        ],
        FRAME: [
          { days: 7, priceMinor: 2_40 },
          { days: 14, priceMinor: 3_90 },
        ],
      },
      maxDaysAhead: 90,
      topBandSize: 4,
      showcaseSize: 8,
      rotationMinutes: 10,
    },
    // Kurumsal mağaza abonelikleri (Faz 8f). Fiyatlar KDV dahil yer tutucudur.
    stores: {
      // Planı olmayan satıcıya vasıta ve emlakta aktif ilan sınırı; diğer kategoriler sınırsız.
      freeQuotas: { vehicles: 3, realEstate: 3 },
      plans: [
        {
          code: 'gallery',
          categories: ['vehicles'],
          quotas: { vehicles: 100 },
          monthlyCreditMinor: 20_00,
          seats: 5,
          periods: [
            { months: 1, priceMinor: 59_00 },
            { months: 3, priceMinor: 159_00 },
            { months: 12, priceMinor: 599_00 },
          ],
        },
        {
          code: 'realEstateOffice',
          categories: ['realEstate'],
          quotas: { realEstate: 200 },
          monthlyCreditMinor: 20_00,
          seats: 5,
          periods: [
            { months: 1, priceMinor: 49_00 },
            { months: 3, priceMinor: 129_00 },
            { months: 12, priceMinor: 499_00 },
          ],
        },
        {
          code: 'epinDealer',
          categories: ['digital'],
          quotas: {},
          monthlyCreditMinor: 10_00,
          seats: 3,
          periods: [
            { months: 1, priceMinor: 39_00 },
            { months: 3, priceMinor: 99_00 },
            { months: 12, priceMinor: 399_00 },
          ],
        },
        {
          // Mağazalar dünyası: giyim, ev, elektronik, kozmetik, süpermarket (giydirme d5).
          code: 'retail',
          categories: ['fashion', 'secondHand', 'cosmetics', 'supermarket'],
          quotas: {},
          monthlyCreditMinor: 10_00,
          seats: 3,
          periods: [
            { months: 1, priceMinor: 39_00 },
            { months: 3, priceMinor: 99_00 },
            { months: 12, priceMinor: 399_00 },
          ],
        },
      ],
      reminderDays: 7,
      renewLeadDays: 1,
      inviteDays: 7,
      signals: { topRatedMin: 4.5, fastShippingHours: 24, cacheMinutes: 15 },
      stock: { max: 10_000, maxQuantityPerOrder: 10, maxVariants: 60, lowAt: 5 },
      bulkUpload: { maxRows: 500, maxDrafts: 500, priceWarnPercent: 50 },
      bestSellers: { windowDays: 90 },
      priceDrop: { windowDays: 14, referenceDays: 30, minHeldDays: 7, minPercent: 5 },
    },
    ads: {
      slots: {
        HOME_TOP: 'DIRECT',
        HOME_LEFT: 'DIRECT',
        HOME_RIGHT: 'DIRECT',
        CATEGORY_TOP: 'DIRECT',
        LISTING_SIDE: 'NETWORK',
        SITE_POPUP: 'DIRECT',
        DIGITAL_TOP: 'DIRECT',
        DIGITAL_LEFT: 'NETWORK',
        DIGITAL_RIGHT: 'NETWORK',
        DIGITAL_POPUP: 'DIRECT',
        // DIGITAL_SQUARE_ABOVE ve DIGITAL_SQUARE_BELOW kapalı: bölümde reklam çok yer tutuyordu.
        GAMES_SPONSORED: 'DIRECT',
      },
      digitalRoot: 'digital',
      popupHours: 24,
      popupMobileDelaySeconds: 3,
      squareCount: 3,
      impressionDedupeMinutes: 60,
      cacheSeconds: 60,
    },
    games: { popularCount: 12, newDays: 30 },
    homeHero: { enabled: true, autoplaySeconds: 7, slides: HERO_SLIDES },
    priceInsight: {
      enabled: true,
      minSample: 5,
      maxPerSeller: 3,
      suspiciousBelowBps: 4_500,
      greatBelowBps: 1_500,
      goodBelowBps: 500,
      highAboveBps: 1_000,
      propertyIndex: { enabled: true, minSample: 5, minSellers: 3, historyWeeks: 52 },
    },
    // Örnek yıllık oranlar. Konutta BNB sınırı: kredi/değer en çok %85, vade en çok 30 yıl.
    loan: {
      enabled: true,
      rateUnit: 'YEARLY',
      vehicle: {
        categories: [
          'vehicles.cars',
          'vehicles.suv',
          'vehicles.electric',
          'vehicles.vans',
          'vehicles.motorcycles',
        ],
        rateBps: 799,
        taxBps: 0,
        termMonths: [12, 24, 36, 60, 84],
        tiers: [{ upToMinor: null, maxShareBps: 10_000, maxMonths: 84 }],
      },
      property: {
        categories: ['realEstate.housing.sale', 'realEstate.projects'],
        rateBps: 275,
        taxBps: 0,
        termMonths: [120, 180, 240, 300, 360],
        tiers: [{ upToMinor: null, maxShareBps: 8_500, maxMonths: 360 }],
      },
    },
    // Aracın aylık maliyeti (ADR-0147): Aralık 2026 fiyatlarıyla örnek tutarlar.
    runningCost: {
      enabled: true,
      categories: [
        'vehicles.cars',
        'vehicles.suv',
        'vehicles.electric',
        'vehicles.vans',
        'vehicles.classic',
      ],
      yearlyKm: 15_000,
      typicalCc: 1_500,
      fuels: {
        petrol: { unitMinor: 140, per100Tenths: 70, taxShareBps: 10_000 },
        diesel: { unitMinor: 167, per100Tenths: 58, taxShareBps: 10_000 },
        lpg: { unitMinor: 65, per100Tenths: 95, taxShareBps: 10_000 },
        hybrid: { unitMinor: 140, per100Tenths: 50, taxShareBps: 10_000 },
        electric: { unitMinor: 30, per100Tenths: 170, taxShareBps: 0 },
      },
      // Данък МПС: kW başına tutar × yaş ve çevre sınıfı.
      tax: {
        basis: 'POWER_KW',
        perUnit: true,
        tiers: [
          { upTo: 55, yearlyMinor: 18 },
          { upTo: 74, yearlyMinor: 28 },
          { upTo: 110, yearlyMinor: 62 },
          { upTo: 150, yearlyMinor: 75 },
          { upTo: null, yearlyMinor: 105 },
        ],
        ages: [
          { upTo: 5, factorBps: 9_200 },
          { upTo: 10, factorBps: 7_500 },
          { upTo: 15, factorBps: 8_000 },
          { upTo: 20, factorBps: 10_000 },
          { upTo: null, factorBps: 13_000 },
        ],
      },
      insuranceMinor: 16_000,
      cascoBps: 400,
      maintenance: { yearlyMinor: 30_000, agePercent: 5 },
      inspectionMinor: 3_500,
      vignetteMinor: 4_950,
    },
    socialLogin: { providers: ['google', 'apple'] },
    coupons: {
      enabled: true,
      maxActivePerStore: 10,
      maxStoreShareBps: 7_000,
      maxDays: 90,
      returnDays: 14,
    },
    // En yüksek pay %50: "2 al 1 öde" açılabilir, "3 al 1 öde" açılamaz.
    multiBuy: {
      enabled: true,
      maxActivePerStore: 3,
      maxQuantity: 10,
      maxShareBps: 5_000,
      maxDays: 90,
    },
    // Ödül, en az sepette %5 komisyonla karşılanır.
    invites: {
      enabled: true,
      rewardMinor: 200,
      minBasketMinor: 4_000,
      validDays: 60,
      delayDays: 14,
      monthlyLimit: 10,
    },
    // Kapalı gelir; panelden önizlenip açılır. Perşembe 10.00.
    newsletter: { enabled: false, weekday: 4, hour: 10, maxItems: 6, minItems: 4 },
    company: NO_COMPANY,
  },
} as const satisfies Record<string, MarketConfigInput>;
