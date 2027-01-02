import { randomUUID } from 'node:crypto';

/**
 * Birim testleri için bellek içi Prisma benzeri veritabanı (katalog, personel, adres, ilan ve
 * moderasyon tabloları). Yalnızca servislerin kullandığı alt küme: eşitlik, `in`, `startsWith`,
 * `contains`, karşılaştırma, `OR`, bileşik tekil anahtarlar, sıralama, imleçli sayfalama,
 * `select`, `increment`, `@updatedAt`, transaction geri alma. Üretim kodunda kullanılmaz.
 */
type Row = Record<string, unknown>;
type Where = Record<string, unknown>;

interface TableSpec {
  readonly uniques: readonly (readonly string[])[];
  readonly defaults: () => Row;
  /** `@updatedAt` alanı her güncellemede ilerler. */
  readonly touch?: boolean;
}

const now = () => new Date();
let sequence = 0;
/** `Listing.number` dizisi (ADR-0140). */
let listingNumber = 10_000_000;
/** Zamana göre sıralı kimlik (UUIDv7 gibi): aynı milisaniyedeki kayıtlar da sıralı. */
const orderedId = () =>
  `0193a5b2-7c1e-7f00-8a00-${(0xa00000000000 + (sequence += 1)).toString(16)}`;
const SPECS: Record<string, TableSpec> = {
  category: {
    uniques: [['id'], ['key']],
    defaults: () => ({ icon: null, sortOrder: 0, enabled: true, archivedAt: null, parentId: null }),
  },
  categorySlug: {
    uniques: [
      ['categoryId', 'locale'],
      ['locale', 'slug'],
    ],
    defaults: () => ({}),
  },
  attributeDefinition: {
    uniques: [['id'], ['categoryId', 'key']],
    defaults: () => ({
      required: false,
      filterable: false,
      dependsOn: null,
      minValue: null,
      maxValue: null,
      maxLength: null,
      sortOrder: 0,
      archivedAt: null,
      createdAt: now(),
      updatedAt: now(),
    }),
  },
  attributeOption: {
    uniques: [['id'], ['attributeId', 'value']],
    defaults: () => ({ parentOptionId: null, sortOrder: 0, archivedAt: null }),
  },
  translation: {
    uniques: [['id'], ['entity', 'entityId', 'locale', 'field']],
    defaults: () => ({ id: randomUUID() }),
  },
  auditLog: { uniques: [['id']], defaults: () => ({ id: randomUUID(), createdAt: now() }) },
  faqItem: {
    uniques: [['id'], ['key']],
    touch: true,
    defaults: () => ({
      id: orderedId(),
      key: null,
      hidden: false,
      texts: {},
      createdAt: now(),
      updatedAt: now(),
    }),
  },
  marketSetting: {
    uniques: [['section']],
    touch: true,
    defaults: () => ({ updatedAt: now() }),
  },
  marketSettingChange: {
    uniques: [['id']],
    defaults: () => ({ id: orderedId(), revertOfId: null, createdAt: now() }),
  },
  review: {
    uniques: [['id'], ['orderId']],
    touch: true,
    defaults: () => ({
      id: randomUUID(),
      comment: null,
      status: 'PUBLISHED',
      flags: [],
      reply: null,
      repliedAt: null,
      editedAt: null,
      moderatedAt: null,
      moderatedById: null,
      moderatedByMarket: null,
      moderationNote: null,
      createdAt: now(),
      updatedAt: now(),
    }),
  },
  reviewReport: {
    uniques: [['id'], ['reviewId', 'reporterMarket', 'reporterId']],
    defaults: () => ({
      id: randomUUID(),
      note: null,
      status: 'OPEN',
      handledById: null,
      handledAt: null,
      createdAt: now(),
    }),
  },
  listingQuestion: {
    uniques: [['id']],
    touch: true,
    defaults: () => ({
      id: orderedId(),
      askerId: null,
      status: 'PUBLISHED',
      answer: null,
      answeredAt: null,
      moderatedAt: null,
      moderatedById: null,
      moderatedByMarket: null,
      moderationNote: null,
      createdAt: now(),
      updatedAt: now(),
    }),
  },
  questionReport: {
    uniques: [['id'], ['questionId', 'reporterId']],
    defaults: () => ({
      id: orderedId(),
      note: null,
      status: 'OPEN',
      handledById: null,
      handledAt: null,
      createdAt: now(),
    }),
  },
  buyRequest: {
    uniques: [['id']],
    touch: true,
    defaults: () => ({
      id: orderedId(),
      placeId: null,
      description: '',
      budgetMinor: null,
      status: 'ACTIVE',
      closedAt: null,
      moderatedAt: null,
      moderatedById: null,
      moderatedByMarket: null,
      moderationNote: null,
      createdAt: now(),
      updatedAt: now(),
    }),
  },
  buyRequestReport: {
    uniques: [['id'], ['requestId', 'reporterId']],
    defaults: () => ({
      id: orderedId(),
      note: null,
      status: 'OPEN',
      handledById: null,
      handledAt: null,
      createdAt: now(),
    }),
  },
  analyticsActiveDay: { uniques: [['day']], touch: true, defaults: () => ({ updatedAt: now() }) },
  legalDocument: {
    uniques: [['id'], ['type', 'version', 'locale']],
    defaults: () => ({
      id: orderedId(),
      title: null,
      body: null,
      changeSummary: null,
      requiresReconsent: false,
      publishedById: null,
      publishedAt: now(),
    }),
  },
  consent: {
    uniques: [['id']],
    defaults: () => ({ id: orderedId(), ipHash: null, userAgent: null, createdAt: now() }),
  },
  feeOverride: {
    uniques: [['id'], ['categoryKey', 'mediated']],
    touch: true,
    defaults: () => ({ id: orderedId(), mediated: false, createdAt: now(), updatedAt: now() }),
  },
  user: {
    uniques: [['id'], ['emailHash']],
    defaults: () => ({
      status: 'ACTIVE',
      staffRoles: [],
      staffMarkets: [],
      totpEnabledAt: null,
      restrictedUntil: null,
      awayUntil: null,
    }),
  },
  session: {
    uniques: [['id']],
    defaults: () => ({ secondFactorAt: null, ipHash: null, deviceHash: null, lastUsedAt: now() }),
  },
  place: { uniques: [['id'], ['code']], defaults: () => ({ lat: null, lng: null }) },
  listing: {
    uniques: [['id'], ['number']],
    touch: true,
    defaults: () => ({
      id: randomUUID(),
      number: (listingNumber += 1),
      status: 'DRAFT',
      attributes: {},
      priceMinor: null,
      negotiable: false,
      swap: false,
      delivery: [],
      safePayment: false,
      shippingPayer: 'BUYER',
      parcelSize: 'M',
      stock: null,
      hasVariants: false,
      placeId: null,
      neighborhood: null,
      publishedAt: null,
      expiresAt: null,
      soldAt: null,
      renewCount: 0,
      rejectCode: null,
      rejectReason: null,
      openFlags: 0,
      createdAt: now(),
      updatedAt: now(),
    }),
  },
  listingPriceChange: {
    uniques: [['id']],
    defaults: () => ({ id: randomUUID(), createdAt: now() }),
  },
  listingPhoto: {
    uniques: [['id']],
    touch: true,
    defaults: () => ({
      id: randomUUID(),
      status: 'PROCESSING',
      uploadKey: null,
      publicKey: null,
      width: null,
      height: null,
      dHash: null,
      failReason: null,
      createdAt: now(),
      updatedAt: now(),
    }),
  },
  listingVariant: {
    uniques: [['id'], ['listingId', 'size', 'color']],
    defaults: () => ({ id: orderedId(), size: '', color: '', sortOrder: 0 }),
  },
  listingVideo: {
    uniques: [['id'], ['listingId']],
    touch: true,
    defaults: () => ({
      id: randomUUID(),
      status: 'PROCESSING',
      uploadKey: null,
      width: null,
      height: null,
      durationMs: null,
      frames: 0,
      failReason: null,
      rejectCode: null,
      rejectNote: null,
      reviewedAt: null,
      createdAt: now(),
      updatedAt: now(),
    }),
  },
  listingEvent: {
    uniques: [['id']],
    defaults: () => ({ id: randomUUID(), actorId: null, reason: null, createdAt: now() }),
  },
  listingFlag: {
    uniques: [['id']],
    defaults: () => ({
      id: randomUUID(),
      field: null,
      photoId: null,
      ruleId: null,
      relatedListingId: null,
      excerpt: null,
      resolution: null,
      resolvedAt: null,
      resolvedById: null,
      createdAt: now(),
    }),
  },
  listingReport: {
    uniques: [['id']],
    defaults: () => ({
      id: randomUUID(),
      note: null,
      status: 'OPEN',
      handledById: null,
      handledAt: null,
      createdAt: now(),
    }),
  },
  conversation: {
    uniques: [['id'], ['listingId', 'buyerMarket', 'buyerId']],
    defaults: () => ({
      id: orderedId(),
      lastMessageAt: now(),
      lastKind: null,
      lastPreview: '',
      lastSide: null,
      sellerLastReadAt: null,
      buyerLastReadAt: null,
      createdAt: now(),
    }),
  },
  message: {
    uniques: [['id']],
    defaults: () => ({
      id: orderedId(),
      side: null,
      body: null,
      photoKey: null,
      offerId: null,
      systemCode: null,
      warnings: [],
      redactedAt: null,
      actorId: null,
      createdAt: now(),
    }),
  },
  offer: {
    uniques: [['id']],
    defaults: () => ({
      id: orderedId(),
      status: 'PENDING',
      previousId: null,
      respondedAt: null,
      createdAt: now(),
    }),
  },
  userBlock: {
    uniques: [['id'], ['blockerId', 'blockedMarket', 'blockedId']],
    defaults: () => ({ id: randomUUID(), createdAt: now() }),
  },
  messagingStrike: {
    uniques: [['id']],
    defaults: () => ({ id: randomUUID(), createdAt: now() }),
  },
  messageReport: {
    uniques: [['id']],
    defaults: () => ({
      id: randomUUID(),
      messageId: null,
      note: null,
      status: 'OPEN',
      handledById: null,
      handledAt: null,
      createdAt: now(),
    }),
  },
  profile: {
    uniques: [['userId']],
    defaults: () => ({ bio: null, avatarKey: null, updatedAt: now() }),
  },
  notification: {
    uniques: [['id']],
    defaults: () => ({ id: orderedId(), readAt: null, createdAt: now() }),
  },
  notificationDelivery: {
    uniques: [['id']],
    defaults: () => ({
      id: orderedId(),
      groupKey: null,
      status: 'PENDING',
      attempts: 0,
      sentAt: null,
      reason: null,
      createdAt: now(),
    }),
  },
  notificationPreference: {
    uniques: [['userId', 'category', 'channel']],
    touch: true,
    defaults: () => ({ updatedAt: now() }),
  },
  order: {
    uniques: [['id'], ['offerId']],
    touch: true,
    defaults: () => ({
      id: orderedId(),
      offerId: null,
      status: 'PENDING_PAYMENT',
      checkoutGroupId: null,
      shippingMinor: 0n,
      shippingPayer: 'BUYER',
      buyerServiceFeeMinor: 0n,
      sellerShippingMinor: 0n,
      parcelSize: null,
      deliveryAddressEnc: null,
      handoverVersion: 0,
      handoverAttempts: 0,
      codRefusedAt: null,
      quantity: 1,
      variantId: null,
      digitalDelivery: null,
      codesViewedAt: null,
      buyerNoteEnc: null,
      deliveryNoteEnc: null,
      deliveryProofKeys: [],
      mediated: false,
      accountEnc: null,
      checklistConfirmedAt: null,
      payoutReleaseAt: null,
      payoutReleasedAt: null,
      payoutHeldAt: null,
      riskScore: null,
      riskHoldAt: null,
      riskReviewedAt: null,
      riskReviewedById: null,
      riskReviewedByMarket: null,
      riskOutcome: null,
      riskNote: null,
      accountSubmittedAt: null,
      mediationVerifiedAt: null,
      supportId: null,
      supportMarket: null,
      supportClaimedAt: null,
      version: 0,
      shipDeadline: null,
      autoRefundAt: null,
      approveDeadline: null,
      shipReminderAt: null,
      approveReminderAt: null,
      paidAt: null,
      shippedAt: null,
      deliveredAt: null,
      completedAt: null,
      cancelledAt: null,
      createdAt: now(),
      updatedAt: now(),
    }),
  },
  orderEvent: {
    uniques: [['id']],
    defaults: () => ({
      id: orderedId(),
      from: null,
      actorId: null,
      ip: null,
      userAgent: null,
      metadata: {},
      createdAt: now(),
    }),
  },
  ledgerAccount: {
    uniques: [['id'], ['code']],
    defaults: () => ({ id: randomUUID(), userId: null, createdAt: now() }),
  },
  journalEntry: {
    uniques: [['id'], ['idempotencyKey']],
    defaults: () => ({ id: orderedId(), orderId: null, createdAt: now() }),
  },
  posting: {
    uniques: [['id']],
    defaults: () => ({ id: orderedId() }),
  },
  idempotencyKey: {
    uniques: [['scope', 'key']],
    defaults: () => ({ response: null, createdAt: now() }),
  },
  payment: {
    uniques: [['id'], ['sessionRef']],
    touch: true,
    defaults: () => ({
      id: orderedId(),
      sessionRef: null,
      providerRef: null,
      itemRef: null,
      status: 'PENDING',
      failureCode: null,
      late: false,
      groupPaymentId: null,
      createdAt: now(),
      updatedAt: now(),
    }),
  },
  checkoutGroup: {
    uniques: [['id']],
    defaults: () => ({ id: orderedId(), createdAt: now() }),
  },
  groupPayment: {
    uniques: [['id'], ['sessionRef']],
    touch: true,
    defaults: () => ({
      id: orderedId(),
      sessionRef: null,
      providerRef: null,
      status: 'PENDING',
      failureCode: null,
      paidAt: null,
      createdAt: now(),
      updatedAt: now(),
    }),
  },
  cartItem: {
    uniques: [['userId', 'listingId', 'variantId']],
    defaults: () => ({ variantId: '', quantity: 1, createdAt: now() }),
  },
  subMerchant: {
    uniques: [['userId']],
    touch: true,
    defaults: () => ({
      providerRef: null,
      status: 'PENDING',
      bankAccountId: null,
      reason: null,
      createdAt: now(),
      updatedAt: now(),
    }),
  },
  promotionPurchase: {
    uniques: [['id'], ['sessionRef']],
    touch: true,
    defaults: () => ({
      id: orderedId(),
      status: 'PENDING',
      creditGrantId: null,
      provider: null,
      sessionRef: null,
      providerRef: null,
      failureCode: null,
      paidAt: null,
      createdAt: now(),
      updatedAt: now(),
    }),
  },
  listingPromotion: {
    uniques: [['id'], ['purchaseId', 'kind']],
    defaults: () => ({ id: orderedId(), createdAt: now() }),
  },
  businessProfile: {
    uniques: [['userId']],
    touch: true,
    defaults: () => ({ status: 'DRAFT', createdAt: now(), updatedAt: now() }),
  },
  store: {
    uniques: [['userId'], ['slug']],
    touch: true,
    defaults: () => ({
      about: null,
      city: null,
      logoKey: null,
      coverKey: null,
      createdAt: now(),
      updatedAt: now(),
    }),
  },
  favorite: {
    uniques: [['id'], ['userId', 'listingId']],
    defaults: () => ({
      id: orderedId(),
      listId: null,
      priceAtSave: null,
      notifiedPriceMinor: null,
      notify: true,
      createdAt: now(),
    }),
  },
  storeFollow: {
    uniques: [['userId', 'storeUserId']],
    defaults: () => ({ lastNotifiedAt: null, createdAt: now() }),
  },
  sellerFollow: {
    uniques: [['userId', 'sellerId']],
    defaults: () => ({ lastNotifiedAt: null, createdAt: now() }),
  },
  storeSubscription: {
    uniques: [['id'], ['userId', 'plan']],
    touch: true,
    defaults: () => ({
      id: orderedId(),
      autoRenew: false,
      reminderSentAt: null,
      renewalFailedAt: null,
      expiredNotifiedAt: null,
      cancelledAt: null,
      createdAt: now(),
      updatedAt: now(),
    }),
  },
  storePurchase: {
    uniques: [['id'], ['sessionRef']],
    touch: true,
    defaults: () => ({
      id: orderedId(),
      status: 'PENDING',
      renewal: false,
      provider: null,
      sessionRef: null,
      providerRef: null,
      failureCode: null,
      paidAt: null,
      createdAt: now(),
      updatedAt: now(),
    }),
  },
  storeCreditGrant: {
    uniques: [['id'], ['userId', 'plan', 'cycleStart']],
    touch: true,
    defaults: () => ({ id: orderedId(), usedMinor: 0n, createdAt: now(), updatedAt: now() }),
  },
  storeMember: {
    uniques: [['id'], ['ownerId', 'userId']],
    defaults: () => ({ id: orderedId(), joinedAt: now() }),
  },
  storeInvite: {
    uniques: [['id'], ['codeHash']],
    defaults: () => ({ id: orderedId(), usedAt: null, usedById: null, createdAt: now() }),
  },
  storeActivity: {
    uniques: [['id']],
    defaults: () => ({ id: orderedId(), targetId: null, createdAt: now() }),
  },
  paymentWebhookEvent: {
    uniques: [['provider', 'eventId']],
    defaults: () => ({ processedAt: null, error: null, createdAt: now() }),
  },
  paymentCommand: {
    uniques: [['id'], ['paymentId', 'type']],
    touch: true,
    defaults: () => ({
      id: orderedId(),
      status: 'PENDING',
      attempts: 0,
      providerRef: null,
      lastError: null,
      createdAt: now(),
      updatedAt: now(),
    }),
  },
  // Uyuşmazlık akışları entegrasyon testinde; burada yalnızca hesap geri alma bildiriminin kaydı.
  penalty: {
    uniques: [['id']],
    defaults: () => ({
      id: orderedId(),
      statement: null,
      listingId: null,
      dsaNoticeId: null,
      startsAt: now(),
      endsAt: null,
      issuedById: null,
      issuedByMarket: null,
      revokedAt: null,
      revokedById: null,
      revokedByMarket: null,
      revokeNote: null,
      createdAt: now(),
    }),
  },
  penaltyAppeal: {
    uniques: [['id'], ['penaltyId']],
    defaults: () => ({
      id: orderedId(),
      status: 'PENDING',
      decisionNote: null,
      decidedAt: null,
      decidedById: null,
      decidedByMarket: null,
      createdAt: now(),
    }),
  },
  dsaNotice: {
    uniques: [['id'], ['tokenHash']],
    defaults: () => ({
      id: orderedId(),
      status: 'UNVERIFIED',
      reporterName: null,
      ipHash: null,
      tokenHash: null,
      tokenExpiresAt: null,
      verifiedAt: null,
      decision: null,
      decisionNote: null,
      decidedAt: null,
      decidedById: null,
      decidedByMarket: null,
      createdAt: now(),
    }),
  },
  phishingDomain: {
    uniques: [['id'], ['domain']],
    defaults: () => ({
      id: orderedId(),
      sources: [],
      status: 'NEW',
      lookalikeOf: null,
      addresses: [],
      hasMx: false,
      reportCount: 0,
      firstSeenAt: now(),
      lastSeenAt: now(),
      decisionNote: null,
      decidedAt: null,
      decidedById: null,
      decidedByMarket: null,
      takedown: 'NONE',
      takedownNote: null,
      takedownAt: null,
      createdAt: now(),
      updatedAt: now(),
    }),
  },
  phishingReport: {
    uniques: [['id']],
    defaults: () => ({ id: orderedId(), note: null, ipHash: null, createdAt: now() }),
  },
  riskAssessment: {
    uniques: [['id'], ['orderId']],
    defaults: () => ({ id: orderedId(), orderId: null, listingId: null, createdAt: now() }),
  },
  dispute: {
    uniques: [['id'], ['orderId']],
    touch: true,
    defaults: () => ({
      id: orderedId(),
      status: 'AWAITING_SELLER',
      version: 0,
      decisionSendBack: false,
      createdAt: now(),
    }),
  },
  shipment: {
    uniques: [['id'], ['orderId', 'kind'], ['carrier', 'trackingNumber']],
    touch: true,
    defaults: () => ({
      id: orderedId(),
      kind: 'OUTBOUND',
      status: 'CREATED',
      shipmentCode: null,
      trackingNumber: null,
      labelUrl: null,
      providerRef: null,
      lastPolledAt: null,
      createdAt: now(),
      updatedAt: now(),
    }),
  },
  shipmentEvent: {
    uniques: [['id'], ['shipmentId', 'eventKey']],
    defaults: () => ({ id: orderedId(), location: null, createdAt: now() }),
  },
  shippingWebhookEvent: {
    uniques: [['provider', 'eventId']],
    defaults: () => ({ processedAt: null, error: null, createdAt: now() }),
  },
  digitalCode: {
    uniques: [['id'], ['codeHash']],
    defaults: () => ({
      id: orderedId(),
      status: 'AVAILABLE',
      orderId: null,
      reservedAt: null,
      soldAt: null,
      createdAt: now(),
    }),
  },
  digitalCodeUpload: {
    uniques: [['id']],
    defaults: () => ({ id: orderedId(), createdAt: now() }),
  },
  orderMessage: {
    uniques: [['id']],
    defaults: () => ({
      id: orderedId(),
      side: null,
      authorId: null,
      authorMarket: null,
      body: null,
      systemCode: null,
      warnings: [],
      redactedAt: null,
      createdAt: now(),
    }),
  },
  digitalCodeView: {
    uniques: [['id']],
    defaults: () => ({ id: orderedId(), ip: null, userAgent: null, createdAt: now() }),
  },
  withdrawal: {
    uniques: [['id']],
    touch: true,
    defaults: () => ({
      id: orderedId(),
      feeMinor: 0n,
      attempts: 0,
      providerRef: null,
      lastError: null,
      reviewedBy: null,
      reviewNote: null,
      reviewedAt: null,
      paidAt: null,
      createdAt: now(),
      updatedAt: now(),
    }),
  },
  reconciliationRun: {
    uniques: [['id'], ['day']],
    defaults: () => ({
      id: orderedId(),
      startedAt: now(),
      finishedAt: null,
      checked: 0,
      issueCount: 0,
    }),
  },
  reconciliationIssue: {
    uniques: [['id'], ['runId', 'entity', 'reference']],
    defaults: () => ({
      id: orderedId(),
      expectedMinor: null,
      actualMinor: null,
      resolvedAt: null,
      createdAt: now(),
    }),
  },
  pushDevice: {
    uniques: [['id'], ['tokenHash']],
    defaults: () => ({ id: orderedId(), createdAt: now(), lastSeenAt: now() }),
  },
  moderationRule: {
    uniques: [['id'], ['folded']],
    touch: true,
    defaults: () => ({
      id: randomUUID(),
      locale: null,
      wholeWord: false,
      active: true,
      createdAt: now(),
      updatedAt: now(),
    }),
  },
};

const OPERATORS = new Set([
  'in',
  'notIn',
  'startsWith',
  'contains',
  'not',
  'equals',
  'lt',
  'lte',
  'gt',
  'gte',
  'isEmpty',
]);
const isPlain = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Date);
const same = (a: unknown, b: unknown) =>
  a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b;
const numeric = (value: unknown) => (value instanceof Date ? value.getTime() : (value as number));
function compare(value: unknown, op: string, arg: unknown): boolean {
  if (value === null || value === undefined) return false;
  const [x, y] = [numeric(value), numeric(arg)];
  return op === 'lt' ? x < y : op === 'lte' ? x <= y : op === 'gt' ? x > y : x >= y;
}

/** Uzun `in` listeleri satır başına baştan taranmasın: liste bir kez kümeye çevrilir. */
const LONG_LIST = 16;
const listSets = new WeakMap<object, Set<unknown>>();
const comparable = (value: unknown) => (value instanceof Date ? value.getTime() : value);
function includes(list: readonly unknown[], value: unknown): boolean {
  if (list.length < LONG_LIST) return list.some((item) => same(item, value));
  let set = listSets.get(list);
  if (!set) listSets.set(list, (set = new Set(list.map(comparable))));
  return set.has(comparable(value));
}

function matches(row: Row, where: Where | undefined): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, condition]) => {
    if (key === 'OR') return (condition as Where[]).some((w) => matches(row, w));
    if (key === 'AND') return (condition as Where[]).every((w) => matches(row, w));
    if (key === 'NOT') return !matches(row, condition as Where);
    if (condition === undefined) return true;
    if (condition === null) return row[key] === null || row[key] === undefined;
    if (isPlain(condition)) {
      const keys = Object.keys(condition);
      if (keys.length > 0 && keys.every((k) => OPERATORS.has(k))) {
        const value = row[key];
        return keys.every((op) => {
          const arg = condition[op];
          if (op === 'in') return includes(arg as unknown[], value);
          if (op === 'notIn') return !includes(arg as unknown[], value);
          if (op === 'startsWith')
            return typeof value === 'string' && value.startsWith(arg as string);
          if (op === 'contains') return typeof value === 'string' && value.includes(arg as string);
          if (op === 'lt' || op === 'lte' || op === 'gt' || op === 'gte') {
            return compare(value, op, arg);
          }
          if (op === 'not')
            return arg === null ? value !== null && value !== undefined : !same(value, arg);
          if (op === 'isEmpty') return (Array.isArray(value) && value.length === 0) === arg;
          return same(value, arg);
        });
      }
      // Bileşik tekil anahtar: { categoryId_locale: { categoryId, locale } }
      return matches(row, condition);
    }
    return same(row[key], condition);
  });
}

function sortRows(rows: Row[], orderBy: unknown): Row[] {
  if (!orderBy) return rows;
  const orders = (Array.isArray(orderBy) ? orderBy : [orderBy]) as Record<string, string>[];
  return [...rows].sort((a, b) => {
    for (const order of orders) {
      for (const [field, direction] of Object.entries(order)) {
        const x = a[field] as number | string;
        const y = b[field] as number | string;
        if (same(x, y)) continue;
        const cmp = x < y ? -1 : 1;
        return direction === 'desc' ? -cmp : cmp;
      }
    }
    return 0;
  });
}

const clone = <T>(value: T): T => structuredClone(value);

/** `Prisma.DbNull` / `Prisma.JsonNull` → `null` (JSON sütunu boş). */
const isNullType = (value: unknown) =>
  typeof value === 'object' &&
  value !== null &&
  ['DbNull', 'JsonNull'].includes(value.constructor.name);
const prismaNulls = (data: Row): Row =>
  Object.fromEntries(Object.entries(data).map(([k, v]) => [k, isNullType(v) ? null : v]));

/**
 * İlişki alanı: tablo adı ve yabancı anahtar (`select`/`include` içinde iç içe okuma). `reverse`:
 * anahtar karşı tablodadır (bire bir ters ilişki, ör. kullanıcının profili).
 */
type Relation = readonly [string, string] | readonly [string, string, 'reverse'];
const RELATIONS: Record<string, Record<string, Relation>> = {
  listing: { seller: ['user', 'sellerId'], category: ['category', 'categoryId'] },
  message: { offer: ['offer', 'offerId'] },
  user: { profile: ['profile', 'userId', 'reverse'] },
  penalty: { appeal: ['penaltyAppeal', 'penaltyId', 'reverse'] },
  penaltyAppeal: { penalty: ['penalty', 'penaltyId'] },
  store: { user: ['user', 'userId'] },
};

function project(row: Row, select: Record<string, unknown> | undefined): Row {
  if (!select) return clone(row);
  return Object.fromEntries(
    Object.entries(select)
      .filter(([, on]) => on === true)
      .map(([key]) => [key, clone(row[key])]),
  );
}

export class UniqueError extends Error {
  readonly code = 'P2002';
}

class Table {
  rows: Row[] = [];
  constructor(
    private readonly name: string,
    private readonly spec: TableSpec,
    private readonly db: MemoryDb,
  ) {}

  private one(where: Where) {
    // Tekil anahtarla okuma dizinden; bulunmazsa ya da koşul başka alan da içeriyorsa tarama.
    const [[name, value] = [], ...rest] = Object.entries(where);
    if (name !== undefined && rest.length === 0) {
      const at = this.spec.uniques.findIndex((fields) => fields.join('_') === name);
      const fields = this.spec.uniques[at];
      const key =
        fields && this.uniqueKey(fields, fields.length > 1 ? (value as Row) : { [name]: value });
      const found = key ? this.uniqueIndex()[at]!.get(key) : undefined;
      if (found && matches(found, where)) return found;
    }
    return this.rows.find((row) => matches(row, where));
  }

  /** Tekil anahtarın metni; PostgreSQL gibi NULL içeren anahtar kimseyle çakışmaz. */
  private uniqueKey(fields: readonly string[], row: Row): string | null {
    const values = fields.map((f) => comparable(row[f]));
    return values.some((v) => v === undefined || v === null)
      ? null
      : JSON.stringify(values.map((v) => (typeof v === 'bigint' ? `${v}n` : v)));
  }

  /**
   * Tekil anahtar dizini: her eklemede bütün satırları taramak katalogda (binlerce çeviri)
   * kareseldir ve CI'da test süresini aşar. Yeni satırlar eklenerek ilerler; satır listesi
   * değişince (silme, geri alma, kopya) ya da anahtar alanı güncellenince baştan kurulur.
   */
  private index: { rows: Row[]; size: number; maps: Map<string, Row>[] } | null = null;

  private uniqueIndex(): Map<string, Row>[] {
    if (!this.index || this.index.rows !== this.rows || this.index.size > this.rows.length) {
      this.index = { rows: this.rows, size: 0, maps: this.spec.uniques.map(() => new Map()) };
    }
    const index = this.index;
    for (; index.size < this.rows.length; index.size += 1) {
      const row = this.rows[index.size]!;
      this.spec.uniques.forEach((fields, i) => {
        const key = this.uniqueKey(fields, row);
        if (key !== null) index.maps[i]!.set(key, row);
      });
    }
    return index.maps;
  }

  private checkUnique(row: Row, except?: Row) {
    const maps = this.uniqueIndex();
    this.spec.uniques.forEach((fields, i) => {
      const key = this.uniqueKey(fields, row);
      const other = key === null ? undefined : maps[i]!.get(key);
      // Testin elle değiştirdiği satır dizinde eski anahtarıyla durabilir.
      if (other && other !== except && this.uniqueKey(fields, other) === key) {
        throw new UniqueError(`${this.name}: ${fields.join(',')} tekil olmalı`);
      }
    });
  }

  /** `select` içinde ilişki alanı (ör. `seller: { select: { status: true } }`). */
  private select(row: Row, select: Record<string, unknown> | undefined): Row {
    const result = project(row, select);
    for (const [key, on] of Object.entries(select ?? {})) {
      if (on === true) continue;
      result[key] = this.related(row, key, (on as { select?: Record<string, unknown> }).select);
    }
    return result;
  }

  private target(row: Row, key: string): { table: Table; row: Row | undefined } {
    const relation = RELATIONS[this.name]?.[key];
    if (!relation) throw new Error(`${this.name}.${key}: ilişki tanımsız`);
    const [name, foreignKey, direction] = relation;
    const table = (this.db as unknown as Record<string, Table>)[name]!;
    const found = table.rows.find((r) =>
      direction === 'reverse' ? r[foreignKey] === row.id : r.id === row[foreignKey],
    );
    return { table, row: found };
  }

  private related(row: Row, key: string, select?: Record<string, unknown>): Row | null {
    const found = this.target(row, key).row;
    return found ? project(found, select) : null;
  }

  withRelations(row: Row, args: { include?: Record<string, unknown> }): Row {
    const result = clone(row);
    const include = args.include;
    if (!include) return result;
    for (const key of Object.keys(RELATIONS[this.name] ?? {})) {
      const spec = include[key];
      if (!spec) continue;
      // İç içe `include` (ör. `penalty: { include: { appeal: true } }`).
      const nested =
        typeof spec === 'object' ? (spec as { include?: Record<string, unknown> }) : {};
      const { table, row: found } = this.target(row, key);
      result[key] = !found
        ? null
        : nested.include
          ? table.withRelations(found, nested)
          : project(found, undefined);
    }
    if (include.slugs) {
      const select = (include.slugs as { select?: Record<string, unknown> }).select;
      result.slugs = this.db.categorySlug.rows
        .filter((s) => s.categoryId === row.id)
        .map((s) => project(s, select));
    }
    if (include._count) {
      const spec = include._count as { select: { attributes: { where?: Where } } };
      result._count = {
        attributes: this.db.attributeDefinition.rows.filter(
          (a) => a.categoryId === row.id && matches(a, spec.select.attributes.where),
        ).length,
      };
    }
    return result;
  }

  findUnique = async (args: {
    where: Where;
    select?: Record<string, unknown>;
    include?: Record<string, unknown>;
  }) => {
    const row = this.one(args.where);
    if (!row) return null;
    return args.select ? this.select(row, args.select) : this.withRelations(row, args);
  };

  findUniqueOrThrow = async (args: { where: Where; select?: Record<string, unknown> }) => {
    const row = await this.findUnique(args);
    if (!row) throw new Error(`${this.name}: kayıt yok`);
    return row;
  };

  findFirst = async (
    args: { where?: Where; orderBy?: unknown; select?: Record<string, unknown> } = {},
  ) => {
    const row = sortRows(
      this.rows.filter((r) => matches(r, args.where)),
      args.orderBy,
    )[0];
    return row ? this.select(row, args.select) : null;
  };

  findFirstOrThrow = async (args: { where?: Where; orderBy?: unknown } = {}) => {
    const row = await this.findFirst(args);
    if (!row) throw new Error(`${this.name}: kayıt yok`);
    return row;
  };

  findMany = async (
    args: {
      where?: Where;
      orderBy?: unknown;
      select?: Record<string, unknown>;
      include?: Record<string, unknown>;
      take?: number;
      cursor?: Where;
      skip?: number;
      distinct?: string[];
    } = {},
  ) => {
    let rows = sortRows(
      this.rows.filter((r) => matches(r, args.where)),
      args.orderBy,
    );
    if (args.distinct) {
      const seen = new Set<string>();
      rows = rows.filter((r) => {
        const key = JSON.stringify(args.distinct!.map((k) => r[k]));
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }
    if (args.cursor) {
      const at = rows.findIndex((r) => matches(r, args.cursor));
      rows = at === -1 ? [] : rows.slice(at);
    }
    rows = rows.slice(args.skip ?? 0, (args.skip ?? 0) + (args.take ?? Number.POSITIVE_INFINITY));
    return rows.map((row) =>
      args.select ? this.select(row, args.select) : this.withRelations(row, args),
    );
  };

  count = async (args: { where?: Where } = {}) =>
    this.rows.filter((r) => matches(r, args.where)).length;

  groupBy = async (args: { by: string[]; where?: Where; _sum?: Record<string, true> }) => {
    const groups = new Map<string, { row: Row; count: number; sums: Record<string, number> }>();
    for (const row of this.rows.filter((r) => matches(r, args.where))) {
      const key = JSON.stringify(args.by.map((f) => row[f]));
      const group = groups.get(key) ?? { row, count: 0, sums: {} };
      group.count += 1;
      for (const field of Object.keys(args._sum ?? {})) {
        group.sums[field] = (group.sums[field] ?? 0) + (row[field] as number);
      }
      groups.set(key, group);
    }
    return [...groups.values()].map(({ row, count, sums }) => ({
      ...Object.fromEntries(args.by.map((f) => [f, row[f]])),
      _count: { _all: count },
      ...(args._sum ? { _sum: sums } : {}),
    }));
  };

  /** Yalnızca `_sum` (sayı veya bigint alanları). */
  aggregate = async (args: { where?: Where; _sum: Record<string, true> }) => {
    const rows = this.rows.filter((r) => matches(r, args.where));
    const sum = Object.fromEntries(
      Object.keys(args._sum).map((field) => {
        if (rows.length === 0) return [field, null];
        const values = rows.map((r) => r[field] as number | bigint);
        return [
          field,
          typeof values[0] === 'bigint'
            ? values.reduce((a, b) => (a as bigint) + (b as bigint), 0n)
            : values.reduce((a, b) => (a as number) + (b as number), 0),
        ];
      }),
    );
    return { _sum: sum };
  };

  create = async (args: { data: Row }) => {
    const row = { ...this.spec.defaults(), ...clone(prismaNulls(args.data)) };
    this.checkUnique(row);
    this.rows.push(row);
    return clone(row);
  };

  createMany = async (args: { data: Row[]; skipDuplicates?: boolean }) => {
    let count = 0;
    for (const data of args.data) {
      try {
        await this.create({ data });
        count += 1;
      } catch (error) {
        if (!(error instanceof UniqueError) || !args.skipDuplicates) throw error;
      }
    }
    return { count };
  };

  /** `{ increment: n }` ve `@updatedAt` uygulanmış yeni değerler. */
  private changes(row: Row, data: Row): Row {
    const result: Row = {};
    for (const [key, value] of Object.entries(clone(prismaNulls(data)))) {
      result[key] =
        isPlain(value) && 'increment' in value
          ? (row[key] as number) + (value.increment as number)
          : value;
    }
    if (this.spec.touch && !('updatedAt' in data)) {
      // Aynı milisaniyedeki iki güncelleme de farklı damga alsın (iyimser kilit testleri).
      const previous = (row.updatedAt as Date | undefined)?.getTime() ?? 0;
      result.updatedAt = new Date(Math.max(Date.now(), previous + 1));
    }
    return result;
  }

  /** Tekil anahtarın alanı değiştiyse dizin eskir. */
  private assign(row: Row, next: Row) {
    if (this.spec.uniques.flat().some((f) => f in next && !same(row[f], next[f]))) {
      this.index = null;
    }
    Object.assign(row, next);
  }

  update = async (args: { where: Where; data: Row }) => {
    const row = this.one(args.where);
    if (!row) throw new Error(`${this.name}: kayıt yok`);
    const next = { ...row, ...this.changes(row, args.data) };
    this.checkUnique(next, row);
    this.assign(row, next);
    return clone(row);
  };

  updateMany = async (args: { where?: Where; data: Row }) => {
    const rows = this.rows.filter((r) => matches(r, args.where));
    for (const row of rows) this.assign(row, this.changes(row, args.data));
    return { count: rows.length };
  };

  delete = async (args: { where: Where }) => {
    const row = this.one(args.where);
    if (!row) throw new Error(`${this.name}: kayıt yok`);
    this.rows = this.rows.filter((r) => r !== row);
    return clone(row);
  };

  deleteMany = async (args: { where?: Where } = {}) => {
    const before = this.rows.length;
    this.rows = this.rows.filter((r) => !matches(r, args.where));
    return { count: before - this.rows.length };
  };

  upsert = async (args: { where: Where; create: Row; update: Row }) =>
    this.one(args.where)
      ? this.update({ where: args.where, data: args.update })
      : this.create({ data: args.create });
}

export class MemoryDb {
  readonly category: Table;
  readonly categorySlug: Table;
  readonly attributeDefinition: Table;
  readonly attributeOption: Table;
  readonly translation: Table;
  readonly auditLog: Table;
  readonly user: Table;
  readonly session: Table;
  readonly place: Table;
  readonly listing: Table;
  readonly listingPriceChange: Table;
  readonly listingEvent: Table;
  readonly listingPhoto: Table;
  readonly listingVariant: Table;
  readonly listingVideo: Table;
  readonly listingFlag: Table;
  readonly listingReport: Table;
  readonly moderationRule: Table;
  readonly conversation: Table;
  readonly message: Table;
  readonly offer: Table;
  readonly userBlock: Table;
  readonly messageReport: Table;
  readonly messagingStrike: Table;
  readonly profile: Table;
  readonly notification: Table;
  readonly notificationDelivery: Table;
  readonly notificationPreference: Table;
  readonly pushDevice: Table;
  readonly order: Table;
  readonly orderEvent: Table;
  readonly ledgerAccount: Table;
  readonly journalEntry: Table;
  readonly posting: Table;
  readonly idempotencyKey: Table;
  readonly payment: Table;
  readonly checkoutGroup: Table;
  readonly groupPayment: Table;
  readonly cartItem: Table;
  readonly subMerchant: Table;
  readonly paymentWebhookEvent: Table;
  readonly paymentCommand: Table;
  readonly promotionPurchase: Table;
  readonly listingPromotion: Table;
  readonly businessProfile: Table;
  readonly store: Table;
  readonly storeSubscription: Table;
  readonly storeFollow: Table;
  readonly sellerFollow: Table;
  readonly favorite: Table;
  readonly storePurchase: Table;
  readonly faqItem: Table;
  readonly storeCreditGrant: Table;
  readonly storeMember: Table;
  readonly storeInvite: Table;
  readonly storeActivity: Table;
  readonly dispute: Table;
  readonly riskAssessment: Table;
  readonly penalty: Table;
  readonly penaltyAppeal: Table;
  readonly dsaNotice: Table;
  readonly phishingDomain: Table;
  readonly phishingReport: Table;
  readonly shipment: Table;
  readonly shipmentEvent: Table;
  readonly shippingWebhookEvent: Table;
  readonly withdrawal: Table;
  readonly digitalCode: Table;
  readonly digitalCodeUpload: Table;
  readonly digitalCodeView: Table;
  readonly orderMessage: Table;
  readonly feeOverride: Table;
  readonly marketSetting: Table;
  readonly marketSettingChange: Table;
  readonly review: Table;
  readonly reviewReport: Table;
  readonly listingQuestion: Table;
  readonly questionReport: Table;
  readonly buyRequest: Table;
  readonly buyRequestReport: Table;
  readonly analyticsActiveDay: Table;
  readonly legalDocument: Table;
  readonly consent: Table;
  readonly reconciliationRun: Table;
  readonly reconciliationIssue: Table;
  private readonly tables: Table[];

  /** Başka bir veritabanının bütün satırları, kopya olarak (tohumlanmış kataloğu paylaşmak için). */
  copyFrom(source: MemoryDb): void {
    const own = this as unknown as Record<string, unknown>;
    for (const [name, table] of Object.entries(source)) {
      if (table instanceof Table) (own[name] as Table).rows = structuredClone(table.rows);
    }
  }

  constructor() {
    const table = (name: string) => new Table(name, SPECS[name]!, this);
    this.category = table('category');
    this.categorySlug = table('categorySlug');
    this.attributeDefinition = table('attributeDefinition');
    this.attributeOption = table('attributeOption');
    this.translation = table('translation');
    this.auditLog = table('auditLog');
    this.user = table('user');
    this.session = table('session');
    this.place = table('place');
    this.listing = table('listing');
    this.listingPriceChange = table('listingPriceChange');
    this.listingEvent = table('listingEvent');
    this.listingPhoto = table('listingPhoto');
    this.listingVariant = table('listingVariant');
    this.listingVideo = table('listingVideo');
    this.listingFlag = table('listingFlag');
    this.listingReport = table('listingReport');
    this.moderationRule = table('moderationRule');
    this.conversation = table('conversation');
    this.message = table('message');
    this.offer = table('offer');
    this.userBlock = table('userBlock');
    this.messageReport = table('messageReport');
    this.messagingStrike = table('messagingStrike');
    this.profile = table('profile');
    this.notification = table('notification');
    this.notificationDelivery = table('notificationDelivery');
    this.notificationPreference = table('notificationPreference');
    this.pushDevice = table('pushDevice');
    this.order = table('order');
    this.orderEvent = table('orderEvent');
    this.ledgerAccount = table('ledgerAccount');
    this.journalEntry = table('journalEntry');
    this.posting = table('posting');
    this.idempotencyKey = table('idempotencyKey');
    this.payment = table('payment');
    this.checkoutGroup = table('checkoutGroup');
    this.groupPayment = table('groupPayment');
    this.cartItem = table('cartItem');
    this.subMerchant = table('subMerchant');
    this.paymentWebhookEvent = table('paymentWebhookEvent');
    this.paymentCommand = table('paymentCommand');
    this.promotionPurchase = table('promotionPurchase');
    this.listingPromotion = table('listingPromotion');
    this.businessProfile = table('businessProfile');
    this.store = table('store');
    this.storeSubscription = table('storeSubscription');
    this.storeFollow = table('storeFollow');
    this.sellerFollow = table('sellerFollow');
    this.favorite = table('favorite');
    this.storePurchase = table('storePurchase');
    this.faqItem = table('faqItem');
    this.storeCreditGrant = table('storeCreditGrant');
    this.storeMember = table('storeMember');
    this.storeInvite = table('storeInvite');
    this.storeActivity = table('storeActivity');
    this.dispute = table('dispute');
    this.riskAssessment = table('riskAssessment');
    this.penalty = table('penalty');
    this.penaltyAppeal = table('penaltyAppeal');
    this.dsaNotice = table('dsaNotice');
    this.phishingDomain = table('phishingDomain');
    this.phishingReport = table('phishingReport');
    this.shipment = table('shipment');
    this.shipmentEvent = table('shipmentEvent');
    this.shippingWebhookEvent = table('shippingWebhookEvent');
    this.withdrawal = table('withdrawal');
    this.reconciliationRun = table('reconciliationRun');
    this.reconciliationIssue = table('reconciliationIssue');
    this.digitalCode = table('digitalCode');
    this.digitalCodeUpload = table('digitalCodeUpload');
    this.digitalCodeView = table('digitalCodeView');
    this.orderMessage = table('orderMessage');
    this.feeOverride = table('feeOverride');
    this.marketSetting = table('marketSetting');
    this.marketSettingChange = table('marketSettingChange');
    this.review = table('review');
    this.reviewReport = table('reviewReport');
    this.listingQuestion = table('listingQuestion');
    this.questionReport = table('questionReport');
    this.buyRequest = table('buyRequest');
    this.buyRequestReport = table('buyRequestReport');
    this.analyticsActiveDay = table('analyticsActiveDay');
    this.legalDocument = table('legalDocument');
    this.consent = table('consent');
    this.tables = [
      this.legalDocument,
      this.consent,
      this.category,
      this.categorySlug,
      this.attributeDefinition,
      this.attributeOption,
      this.translation,
      this.auditLog,
      this.user,
      this.session,
      this.place,
      this.listing,
      this.listingPriceChange,
      this.listingEvent,
      this.listingPhoto,
      this.listingVariant,
      this.listingVideo,
      this.listingFlag,
      this.listingReport,
      this.moderationRule,
      this.conversation,
      this.message,
      this.offer,
      this.userBlock,
      this.messageReport,
      this.messagingStrike,
      this.profile,
      this.notification,
      this.notificationDelivery,
      this.notificationPreference,
      this.pushDevice,
      this.order,
      this.orderEvent,
      this.riskAssessment,
      this.penalty,
      this.penaltyAppeal,
      this.dsaNotice,
      this.phishingDomain,
      this.phishingReport,
      this.ledgerAccount,
      this.journalEntry,
      this.posting,
      this.idempotencyKey,
      this.payment,
      this.subMerchant,
      this.paymentWebhookEvent,
      this.paymentCommand,
      this.promotionPurchase,
      this.listingPromotion,
      this.businessProfile,
      this.store,
      this.storeSubscription,
      this.favorite,
      this.storePurchase,
      this.faqItem,
      this.storeCreditGrant,
      this.storeMember,
      this.storeInvite,
      this.storeActivity,
      this.shipment,
      this.shipmentEvent,
      this.shippingWebhookEvent,
      this.withdrawal,
      this.reconciliationRun,
      this.reconciliationIssue,
      this.digitalCode,
      this.digitalCodeUpload,
      this.digitalCodeView,
      this.orderMessage,
      this.feeOverride,
      this.marketSetting,
      this.marketSettingChange,
      this.review,
      this.reviewReport,
      this.listingQuestion,
      this.questionReport,
      this.buyRequest,
      this.buyRequestReport,
      this.analyticsActiveDay,
    ];
  }

  /** Hata olursa tüm tablolar işlem öncesine döner. */
  $transaction = async <T>(fn: (tx: MemoryDb) => Promise<T>): Promise<T> => {
    const snapshot = this.tables.map((t) => clone(t.rows));
    try {
      return await fn(this);
    } catch (error) {
      this.tables.forEach((t, i) => (t.rows = snapshot[i]!));
      throw error;
    }
  };

  /**
   * Yalnızca satır kilitleri (`SELECT "id" FROM "<Tablo>" WHERE "id" = … FOR UPDATE`; abonelikte
   * `"userId" = … AND "plan" = …`). Bellekte kilit yoktur; satır varsa döner.
   */
  $queryRaw = async (query: {
    readonly strings: readonly string[];
    readonly values: unknown[];
  }) => {
    const sql = query.strings.join('?');
    const table = /FROM "(\w+)"/.exec(sql)?.[1];
    if (!table || !sql.includes('FOR UPDATE')) throw new Error(`Desteklenmeyen sorgu: ${sql}`);
    const rows = (this as unknown as Record<string, Table>)[
      table.charAt(0).toLowerCase() + table.slice(1)
    ]!.rows;
    const [first, second] = query.values;
    const found = sql.includes('"plan" =')
      ? rows.filter((r) => r.userId === first && r.plan === second)
      : rows.filter((r) => r.id === first);
    return found.map((r) => ({ id: r.id }));
  };

  /** Yalnızca kategori taşıma sorgusu (yol öneki ve derinlik). */
  $executeRaw = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const sql = strings.join('?');
    if (!sql.includes('UPDATE "Category"')) throw new Error(`Desteklenmeyen sorgu: ${sql}`);
    const [newPath, from, delta, like] = values as [string, number, number, string];
    const prefix = like.slice(0, -1);
    const rows = this.category.rows.filter((r) => (r.path as string).startsWith(prefix));
    for (const row of rows) {
      row.path = newPath + (row.path as string).slice(from - 1);
      row.depth = (row.depth as number) + delta;
    }
    return rows.length;
  };
}

/** `DatabaseRouter` yerine: her markete ayrı bellek içi veritabanı. */
export function memoryRouter() {
  const dbs = { TR: new MemoryDb(), BG: new MemoryDb() };
  return { dbs, router: { db: (market: 'TR' | 'BG') => dbs[market] } };
}
