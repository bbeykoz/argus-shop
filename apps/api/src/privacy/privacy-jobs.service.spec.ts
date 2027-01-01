import { meta, USER_ID } from '../../test/kyc-helpers.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { testEnv } from '../test-env.js';
import { PrivacyJobs } from './privacy-jobs.service.js';

void meta;
const pii = new PiiCrypto(testEnv());
const REQUEST_ID = '0193a5b2-7c1e-7f00-8a00-00000000000e';

function fullUser(overrides: Record<string, unknown> = {}) {
  const at = new Date('2026-12-01T00:00:00Z');
  const listing = {
    id: 'l1',
    status: 'ACTIVE',
    categoryId: 'c1',
    title: 'Колело за продан',
    description: 'Добро състояние, малко използвано.',
    originalLocale: 'bg',
    attributes: { brand: 'trek' },
    priceMinor: 25000n,
    currency: 'EUR',
    delivery: ['PICKUP'],
    placeId: null,
    neighborhood: null,
    createdAt: at,
    publishedAt: at,
    expiresAt: at,
    soldAt: null,
    _count: { photos: 1 },
    photos: [{ uploadKey: null, publicKey: 'public/listings/bg/l1/p1' }],
    video: { id: 'v1', listingId: 'l1', uploadKey: null, frames: 1 } as object | null,
  };
  return {
    id: USER_ID,
    locale: 'bg',
    status: 'PENDING_DELETION',
    emailEnc: pii.encrypt('BG', 'ivan@example.bg'),
    emailVerifiedAt: at,
    phoneEnc: null,
    phoneVerifiedAt: null,
    type: 'BUSINESS',
    kycLevel: 3,
    totpEnabledAt: at,
    createdAt: at,
    identityVerifiedAt: at,
    nationalIdEnc: pii.encrypt('BG', '9001151230'),
    legalNameEnc: pii.encrypt('BG', 'Иван Петров'),
    profile: { displayName: 'Иван', bio: null, avatarKey: 'avatars/bg/u/a.png' },
    sessions: [
      { deviceName: null, userAgent: 'ua', createdAt: at, lastUsedAt: at, revokedAt: null },
    ],
    socialAccounts: [{ provider: 'google', createdAt: at, lastUsedAt: at }],
    consents: [
      { granted: true, createdAt: at, document: { type: 'TERMS', version: 'v1', locale: 'bg' } },
    ],
    bankAccounts: [
      {
        ibanEnc: pii.encrypt('BG', 'BG80BNBG96611020345678'),
        holderNameEnc: pii.encrypt('BG', 'IVAN PETROV'),
        isDefault: true,
        createdAt: at,
        deletedAt: null,
      },
    ],
    business: {
      taxIdType: 'EIK',
      taxIdEnc: pii.encrypt('BG', '121775454'),
      legalName: 'Firma EOOD',
      taxOffice: null,
      vatNumber: null,
      addressLine: 'ul. 1',
      city: 'Sofia',
      district: null,
      postalCode: null,
      invoiceEmail: null,
      status: 'APPROVED',
      documentKeys: ['kyc/business/bg/u/d.pdf'],
      submittedAt: at,
    },
    identityVerifications: [{ provider: 'dev', status: 'VERIFIED', createdAt: at, decidedAt: at }],
    dataRequests: [
      {
        type: 'EXPORT',
        status: 'PENDING',
        createdAt: at,
        completedAt: null,
        fileKey: 'exports/bg/u/old.json',
      },
    ],
    listings: [
      listing,
      {
        ...listing,
        id: 'l2',
        status: 'DRAFT',
        priceMinor: null,
        _count: { photos: 1 },
        photos: [{ uploadKey: 'uploads/listings/bg/l2/u1', publicKey: null }],
        video: null,
      },
    ],
    favoriteLists: [{ id: 'fl1', name: 'Колела', createdAt: at }],
    favorites: [{ listingId: 'l9', listId: 'fl1', notify: true, note: 'Размер 42', createdAt: at }],
    storeFollows: [{ createdAt: at, store: { slug: 'velo', name: 'Вело' } }],
    sellerFollows: [{ createdAt: at, seller: { profile: { displayName: 'Мария' } } }],
    cartItems: [{ listingId: 'l7', quantity: 2, addedPriceMinor: 1_500n, createdAt: at }],
    garageItems: [
      {
        name: 'Семейната',
        categoryId: 'c2',
        attributes: { brand: 'skoda', year: 2019 },
        placeId: null,
        dates: [{ kind: 'inspection', dueOn: at, sentDays: null }],
        createdAt: at,
      },
    ],
    viewingBookings: [{ listingId: 'l7', startsAt: at, bookedAt: at }],
    choiceBoards: [
      {
        title: 'Нова кола',
        items: [{ listingId: 'l7' }, { listingId: 'l9' }],
        createdAt: at,
        expiresAt: at,
      },
    ],
    savedAddresses: [
      {
        label: 'Дом',
        dataEnc: pii.encrypt('BG', JSON.stringify({ kind: 'ADDRESS', line: 'ул. Шипка 1' })),
        isDefault: true,
        createdAt: at,
      },
    ],
    savedSearches: [
      {
        name: 'Колела',
        categoryId: 'c1',
        filters: { priceMax: 50000 },
        notify: true,
        createdAt: at,
      },
    ],
    listingReports: [
      { listingId: 'l8', reason: 'FRAUD', note: null, status: 'OPEN', createdAt: at },
    ],
    ...overrides,
  };
}

function setup(
  options: { request?: unknown; user?: unknown; due?: { id: string }[]; expired?: unknown[] } = {},
) {
  const request =
    options.request === undefined
      ? { id: REQUEST_ID, type: 'EXPORT', status: 'PENDING', userId: USER_ID }
      : options.request;
  const user = options.user === undefined ? fullUser() : options.user;
  const makeDb = (user: unknown) => {
    const db = {
      dataRequest: {
        findUnique: vi.fn(async () => request),
        update: vi.fn(async () => ({})),
        updateMany: vi.fn(async () => ({ count: 1 })),
        findMany: vi.fn(async () => options.expired ?? []),
      },
      user: {
        findUniqueOrThrow: vi.fn(async () => user),
        findUnique: vi.fn(async () => user),
        findMany: vi.fn(async () => options.due ?? []),
        update: vi.fn(async () => ({})),
      },
      auditLog: {
        findMany: vi.fn(async () => [
          { action: 'auth.login', createdAt: new Date(), userAgent: 'ua' },
        ]),
      },
      session: { deleteMany: vi.fn() },
      oneTimeToken: { deleteMany: vi.fn() },
      recoveryCode: { deleteMany: vi.fn() },
      socialAccount: { deleteMany: vi.fn() },
      bankAccount: { deleteMany: vi.fn() },
      businessProfile: { deleteMany: vi.fn() },
      store: { deleteMany: vi.fn() },
      storeSubscription: { deleteMany: vi.fn() },
      storeCreditGrant: { deleteMany: vi.fn() },
      storeMember: { deleteMany: vi.fn() },
      storeInvite: { deleteMany: vi.fn() },
      storeActivity: { deleteMany: vi.fn() },
      identityVerification: { deleteMany: vi.fn() },
      profile: {
        deleteMany: vi.fn(),
        findUnique: vi.fn(async () => ({ displayName: 'Мария' })),
      },
      listing: { deleteMany: vi.fn(), findUnique: vi.fn(async () => ({ title: 'Колело' })) },
      digitalCode: { deleteMany: vi.fn() },
      conversation: {
        findMany: vi.fn(async (args: { where: { OR?: unknown[] } }) =>
          // Dışa aktarma sorgusu (OR) BG'de alıcı olarak bir sohbet bulur.
          user && args.where.OR
            ? [
                {
                  id: '0193a5b2-7c1e-7f00-8a00-0000000000c1',
                  listingId: 'l7',
                  sellerId: 's1',
                  buyerMarket: 'BG',
                  buyerId: USER_ID,
                  createdAt: new Date('2026-12-02T00:00:00Z'),
                },
              ]
            : [],
        ),
        deleteMany: vi.fn(),
        updateMany: vi.fn(),
      },
      message: {
        findMany: vi.fn(async () => [
          {
            createdAt: new Date('2026-12-02T00:00:00Z'),
            side: 'BUYER',
            kind: 'TEXT',
            body: 'Здравей',
            photoKey: null,
            offer: null,
            systemCode: null,
          },
        ]),
        deleteMany: vi.fn(),
        updateMany: vi.fn(),
      },
      offer: { deleteMany: vi.fn() },
      orderMessage: { updateMany: vi.fn() },
      messageReport: { deleteMany: vi.fn(), updateMany: vi.fn() },
      messagingStrike: { deleteMany: vi.fn() },
      userBlock: { deleteMany: vi.fn() },
      notification: {
        deleteMany: vi.fn(),
        findMany: vi.fn(async () => [
          { type: 'offerReceived', data: { amount: 1 }, readAt: null, createdAt: new Date() },
        ]),
      },
      notificationDelivery: { deleteMany: vi.fn() },
      notificationPreference: {
        deleteMany: vi.fn(),
        findMany: vi.fn(async () => [{ category: 'offers', channel: 'SMS', enabled: true }]),
      },
      pushDevice: { deleteMany: vi.fn() },
      favorite: { deleteMany: vi.fn() },
      favoriteList: { deleteMany: vi.fn() },
      savedSearch: { deleteMany: vi.fn() },
      savedAddress: { deleteMany: vi.fn() },
      garageItem: { deleteMany: vi.fn() },
      choiceBoard: { deleteMany: vi.fn() },
      viewingSlot: { updateMany: vi.fn() },
      storeFollow: { deleteMany: vi.fn() },
      sellerFollow: { deleteMany: vi.fn() },
      cartItem: { deleteMany: vi.fn() },
      coupon: {
        updateMany: vi.fn(),
        findMany: vi.fn(async () => [
          {
            code: 'ARGUSDAVET1',
            ownerId: USER_ID,
            kind: 'FIXED',
            amountMinor: 200n,
            percentBps: null,
            currency: 'EUR',
            endsAt: new Date(),
            createdAt: new Date(),
          },
        ]),
      },
      invite: {
        deleteMany: vi.fn(),
        findMany: vi.fn(async () => [
          { inviterId: USER_ID, status: 'PENDING', createdAt: new Date(), decidedAt: null },
        ]),
      },
      multiBuy: {
        findMany: vi.fn(async () => [
          {
            kind: 'BUY_PAY',
            minQuantity: 3,
            payQuantity: 2,
            percentBps: null,
            categoryKey: null,
            endsAt: new Date(),
            createdAt: new Date(),
          },
        ]),
      },
      couponRedemption: {
        findMany: vi.fn(async () => [
          {
            coupon: { code: 'VELO10' },
            discountMinor: 150n,
            status: 'ACTIVE',
            createdAt: new Date(),
          },
        ]),
      },
      listingReport: { deleteMany: vi.fn() },
      review: {
        updateMany: vi.fn(),
        findMany: vi.fn(async () =>
          user
            ? [
                {
                  buyerId: USER_ID,
                  sellerId: 'seller',
                  orderId: 'order-1',
                  rating: 5,
                  comment: 'Hızlı kargo',
                  reply: null,
                  status: 'PUBLISHED',
                  createdAt: new Date(),
                  editedAt: null,
                  repliedAt: null,
                  _count: { photos: 2 },
                },
              ]
            : [],
        ),
      },
      reviewPhoto: {
        deleteMany: vi.fn(),
        findMany: vi.fn(async () => (user ? [{ publicKey: 'public/reviews/bg/o1/p1' }] : [])),
      },
      reviewReport: { deleteMany: vi.fn(), findMany: vi.fn(async () => []) },
      questionReport: { deleteMany: vi.fn(), findMany: vi.fn(async () => []) },
      buyRequestReport: { deleteMany: vi.fn(), findMany: vi.fn(async () => []) },
      buyRequest: {
        deleteMany: vi.fn(),
        findMany: vi.fn(async () => [
          {
            title: 'Kız çocuk bisikleti',
            description: '16 jant',
            categoryId: 'c1',
            placeId: null,
            budgetMinor: 250_000n,
            currency: 'TRY',
            status: 'ACTIVE',
            createdAt: new Date(),
            expiresAt: new Date(),
          },
        ]),
      },
      listingQuestion: {
        deleteMany: vi.fn(),
        updateMany: vi.fn(),
        findMany: vi.fn(async () => [
          {
            listingId: 'l5',
            askerId: USER_ID,
            text: 'Kutusu var mı?',
            answer: 'Var.',
            status: 'PUBLISHED',
            createdAt: new Date(),
            answeredAt: new Date(),
          },
          {
            listingId: 'l1',
            askerId: 'başkası',
            text: 'Takas olur mu?',
            answer: 'Hayır.',
            status: 'PUBLISHED',
            createdAt: new Date(),
            answeredAt: new Date(),
          },
        ]),
      },
      dispute: {
        findMany: vi.fn(async () =>
          user
            ? [
                {
                  buyerId: 'buyer',
                  sellerId: USER_ID,
                  orderId: 'order-2',
                  reason: 'NOT_AS_DESCRIBED',
                  status: 'RESOLVED',
                  createdAt: new Date(),
                  description: 'Alıcının açıklaması',
                  sellerStatement: 'Ürün ilandakiyle aynı',
                  respondedAt: new Date(),
                  appealedBy: 'BUYER',
                  appealedAt: new Date(),
                  appealStatement: 'Alıcının itirazı',
                  decidedAt: new Date(),
                  decisionOutcome: 'PARTIAL_REFUND',
                  decisionReason: 'Kısmi iade uygun',
                  decisionRefundMinor: 1500n,
                  outcome: 'PARTIAL_REFUND',
                  refundMinor: 1500n,
                  resolvedAt: new Date(),
                  order: { currency: 'EUR' },
                  evidence: [
                    { kind: 'IMAGE', contentType: 'image/webp', size: 1200, createdAt: new Date() },
                  ],
                },
              ]
            : [],
        ),
      },
      supportTicket: {
        deleteMany: vi.fn(),
        findMany: vi.fn(async () =>
          user
            ? [
                {
                  number: 7,
                  category: 'ORDER',
                  subject: 'Kargo gelmedi',
                  status: 'CLOSED',
                  createdAt: new Date(),
                  closedAt: new Date(),
                  rating: 4,
                  ratingComment: null,
                  messages: [
                    {
                      author: 'USER',
                      body: 'Kargom nerede?',
                      createdAt: new Date(),
                      _count: { attachments: 1 },
                    },
                  ],
                },
              ]
            : [],
        ),
      },
      supportAttachment: {
        findMany: vi.fn(async () => (user ? [{ key: 'support/bg/u/a.webp' }] : [])),
      },
      $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
    };
    return db;
  };
  // BG kullanıcısının verisi BG anahtarıyla şifreli; TR veritabanında kullanıcı yok.
  const db = makeDb(user);
  const dbs = { BG: db, TR: makeDb(null) };
  const storage = {
    put: vi.fn(async () => undefined),
    delete: vi.fn(async () => undefined),
    createDownload: vi.fn(async (key: string) => `https://s3.test/${key}`),
  };
  const mail = { sendInBackground: vi.fn() };
  const audit = { record: vi.fn(async () => undefined) };
  const jobs = new PrivacyJobs(
    { db: (m: 'TR' | 'BG') => dbs[m] } as never,
    pii,
    storage as never,
    mail as never,
    audit as never,
  );
  return { jobs, db, dbs, storage, mail, audit };
}

describe('PrivacyJobs.processExport', () => {
  it('tüm verileri çözülmüş hâlde dosyaya yazar ve bağlantıyı e-postayla gönderir', async () => {
    const { jobs, storage, db, mail } = setup();
    await jobs.processExport('BG', REQUEST_ID);
    const [key, body, type] = storage.put.mock.calls[0] as unknown as [string, string, string];
    expect(key).toBe(`exports/bg/${USER_ID}/${REQUEST_ID}.json`);
    expect(type).toBe('application/json; charset=utf-8');
    const file = JSON.parse(body);
    expect(file.account).toMatchObject({
      email: 'ivan@example.bg',
      phone: null,
      twoFactorEnabled: true,
      identity: { nationalId: '9001151230', legalName: 'Иван Петров' },
    });
    expect(file.listings).toEqual([
      expect.objectContaining({
        title: 'Колело за продан',
        price: { amountMinor: 25000, currency: 'EUR' },
        photos: 1,
      }),
      expect.objectContaining({ price: null }),
    ]);
    expect(file.bankAccounts[0]).toMatchObject({
      iban: 'BG80BNBG96611020345678',
      holderName: 'IVAN PETROV',
    });
    expect(file.business).toMatchObject({ taxId: '121775454', documents: 1 });
    expect(file.favorites).toEqual([
      expect.objectContaining({ listingId: 'l9', listId: 'fl1', note: 'Размер 42' }),
    ]);
    expect(file.favoriteLists[0]).toMatchObject({ name: 'Колела' });
    expect(file.coupons).toMatchObject([{ code: 'ARGUSDAVET1', role: 'OWNER', amountMinor: 200 }]);
    expect(file.invites).toMatchObject([{ role: 'INVITER', status: 'PENDING' }]);
    expect(file.multiBuys).toMatchObject([{ kind: 'BUY_PAY', minQuantity: 3, payQuantity: 2 }]);
    expect(file.couponRedemptions).toMatchObject([{ code: 'VELO10', discountMinor: 150 }]);
    expect(file.storeFollows).toEqual([
      { slug: 'velo', name: 'Вело', createdAt: expect.any(String) },
    ]);
    expect(file.sellerFollows).toEqual([{ name: 'Мария', createdAt: expect.any(String) }]);
    expect(file.buyRequests).toEqual([
      expect.objectContaining({ title: 'Kız çocuk bisikleti', budgetMinor: 250_000 }),
    ]);
    expect(file.cart).toEqual([
      { listingId: 'l7', quantity: 2, addedPriceMinor: 1500, createdAt: expect.any(String) },
    ]);
    expect(file.savedAddresses).toEqual([
      {
        label: 'Дом',
        address: { kind: 'ADDRESS', line: 'ул. Шипка 1' },
        isDefault: true,
        createdAt: expect.any(String),
      },
    ]);
    expect(file.garage).toEqual([
      expect.objectContaining({
        name: 'Семейната',
        dates: [{ kind: 'inspection', dueOn: expect.any(String) }],
      }),
    ]);
    expect(file.viewings).toEqual([expect.objectContaining({ listingId: 'l7' })]);
    expect(file.choiceBoards).toEqual([
      expect.objectContaining({ title: 'Нова кола', listingIds: ['l7', 'l9'] }),
    ]);
    expect(file.savedSearches[0]).toMatchObject({ filters: { priceMax: 50000 } });
    expect(file.listingReports[0]).toMatchObject({ reason: 'FRAUD', status: 'OPEN' });
    expect(file.reviews).toEqual([
      expect.objectContaining({ role: 'AUTHOR', rating: 5, comment: 'Hızlı kargo', photos: 2 }),
    ]);
    expect(file.reviewReports).toEqual([]);
    // Karşı tarafın yazdığı verilmez (giydirme e3).
    expect(file.questions).toEqual([
      expect.objectContaining({ role: 'ASKER', text: 'Kutusu var mı?', answer: null }),
      expect.objectContaining({ role: 'SELLER', text: null, answer: 'Hayır.' }),
    ]);
    // Destek talepleri (Faz 8j): görevli iç notları sorguda dışarıda bırakılır.
    expect(file.supportTickets).toEqual([
      expect.objectContaining({
        number: 7,
        subject: 'Kargo gelmedi',
        messages: [expect.objectContaining({ body: 'Kargom nerede?', attachments: 1 })],
      }),
    ]);
    expect(db.supportTicket.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: { messages: expect.objectContaining({ where: { internal: false } }) },
      }),
    );
    // Uyuşmazlık: kullanıcının kendi metni ve kanıtı; karşı tarafın metni dosyaya girmez.
    expect(file.disputes).toEqual([
      expect.objectContaining({
        role: 'SELLER',
        statement: 'Ürün ilandakiyle aynı',
        appeal: null,
        decision: expect.objectContaining({
          outcome: 'PARTIAL_REFUND',
          refund: { amountMinor: 1500, currency: 'EUR' },
        }),
        evidence: [expect.objectContaining({ kind: 'IMAGE', size: 1200 })],
      }),
    ]);
    expect(body).not.toContain('Alıcının');
    expect(db.dispute.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          evidence: expect.objectContaining({ where: { uploaderId: USER_ID } }),
        }),
      }),
    );
    expect(file.profile).toEqual({ displayName: 'Иван', bio: null, hasAvatar: true });
    expect(file.conversations).toEqual([
      expect.objectContaining({
        market: 'BG',
        role: 'BUYER',
        listingTitle: 'Колело',
        counterpart: 'Мария',
        messages: [expect.objectContaining({ fromMe: true, text: 'Здравей' })],
      }),
    ]);
    expect(file.notifications[0]).toMatchObject({ type: 'offerReceived' });
    expect(file.notificationPreferences).toEqual([
      { category: 'offers', channel: 'SMS', enabled: true },
    ]);
    expect(storage.createDownload).toHaveBeenCalledWith(
      key,
      604_800,
      expect.stringMatching(/^argus-\d{4}-\d{2}-\d{2}\.json$/),
    );
    expect(db.dataRequest.update).toHaveBeenCalledWith({
      where: { id: REQUEST_ID },
      data: expect.objectContaining({ status: 'COMPLETED', fileKey: key }),
    });
    const sent = (
      mail.sendInBackground.mock.calls[0] as unknown as [{ to: string; subject: string }]
    )[0];
    expect(sent).toMatchObject({
      to: 'ivan@example.bg',
      subject: 'Данните ви са готови за изтегляне',
    });
  });

  it('kimliksiz, profilsiz, kurumsalsız kullanıcı', async () => {
    const { jobs, storage } = setup({
      user: fullUser({ identityVerifiedAt: null, profile: null, business: null }),
    });
    await jobs.processExport('BG', REQUEST_ID);
    const file = JSON.parse((storage.put.mock.calls[0] as unknown as [string, string])[1]);
    expect(file.account.identity).toBeNull();
    expect(file.profile).toBeNull();
    expect(file.business).toBeNull();
  });

  it('talep yok, başka türde veya bekleyen değilse hiçbir şey yapmaz', async () => {
    for (const request of [
      null,
      { type: 'DELETION', status: 'PENDING' },
      { type: 'EXPORT', status: 'COMPLETED' },
    ]) {
      const { jobs, storage } = setup({ request });
      await jobs.processExport('BG', REQUEST_ID);
      expect(storage.put).not.toHaveBeenCalled();
    }
  });

  it('başarısız talebi işaretler', async () => {
    const { jobs, db } = setup();
    await jobs.markExportFailed('BG', REQUEST_ID);
    expect(db.dataRequest.updateMany).toHaveBeenCalledWith({
      where: { id: REQUEST_ID, status: 'PENDING' },
      data: { status: 'FAILED', completedAt: expect.any(Date) },
    });
  });
});

describe('PrivacyJobs.anonymize', () => {
  it('kişisel verileri siler, dosyaları kaldırır, son e-postayı gönderir', async () => {
    const { jobs, db, dbs, storage, mail } = setup();
    await expect(jobs.anonymize('BG', USER_ID)).resolves.toBe(true);
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: USER_ID },
      data: expect.objectContaining({
        status: 'DELETED',
        emailHash: `deleted:${USER_ID}`,
        emailEnc: '',
        nationalIdHash: null,
        kycLevel: 0,
      }),
    });
    for (const table of [
      'session',
      'bankAccount',
      'businessProfile',
      'profile',
      'favorite',
      'favoriteList',
      'savedSearch',
      'savedAddress',
      'garageItem',
      'choiceBoard',
      'storeFollow',
      'cartItem',
    ] as const) {
      expect(db[table].deleteMany).toHaveBeenCalledWith({ where: { userId: USER_ID } });
    }
    expect(db.listing.deleteMany).toHaveBeenCalledWith({ where: { sellerId: USER_ID } });
    // Aldığı gezme saati başkasına açılır (ADR-0149).
    expect(db.viewingSlot.updateMany).toHaveBeenCalledWith({
      where: { buyerId: USER_ID },
      data: { buyerId: null, bookedAt: null, remindedHours: null },
    });
    // Takip iki yönde de silinir (ADR-0133).
    expect(db.sellerFollow.deleteMany).toHaveBeenCalledWith({
      where: { OR: [{ userId: USER_ID }, { sellerId: USER_ID }] },
    });
    expect(db.invite.deleteMany).toHaveBeenCalledWith({
      where: { inviteeId: USER_ID, status: 'PENDING' },
    });
    // Kuponları kapanır (ADR-0119).
    expect(db.coupon.updateMany).toHaveBeenCalledWith({
      where: { OR: [{ ownerId: USER_ID }, { storeUserId: USER_ID }], disabledAt: null },
      data: { disabledAt: expect.any(Date) },
    });
    expect(db.digitalCode.deleteMany).toHaveBeenCalledWith({
      where: { sellerId: USER_ID, status: 'AVAILABLE' },
    });
    expect(db.listingReport.deleteMany).toHaveBeenCalledWith({ where: { reporterId: USER_ID } });
    // Yorum metni ve yanıtları silinir, yıldız kalır (Faz 8i); şikâyetler her markette kalkar.
    expect(db.review.updateMany).toHaveBeenCalledWith({
      where: { buyerId: USER_ID },
      data: { comment: null },
    });
    expect(db.reviewPhoto.deleteMany).toHaveBeenCalledWith({
      where: { review: { buyerId: USER_ID } },
    });
    expect(db.review.updateMany).toHaveBeenCalledWith({
      where: { sellerId: USER_ID },
      data: { reply: null, repliedAt: null },
    });
    // Cevapsız sorular silinir, cevaplılar kimliksiz kalır (giydirme e3).
    expect(db.listingQuestion.deleteMany).toHaveBeenCalledWith({
      where: { askerId: USER_ID, answer: null },
    });
    expect(db.listingQuestion.updateMany).toHaveBeenCalledWith({
      where: { askerId: USER_ID },
      data: { askerId: null },
    });
    expect(db.questionReport.deleteMany).toHaveBeenCalledWith({ where: { reporterId: USER_ID } });
    expect(db.buyRequest.deleteMany).toHaveBeenCalledWith({ where: { buyerId: USER_ID } });
    expect(db.buyRequestReport.deleteMany).toHaveBeenCalledWith({ where: { reporterId: USER_ID } });
    // Destek talepleri ve ekleri silinir (Faz 8j).
    expect(db.supportTicket.deleteMany).toHaveBeenCalledWith({ where: { userId: USER_ID } });
    for (const market of ['TR', 'BG'] as const) {
      expect(dbs[market].reviewReport.deleteMany).toHaveBeenCalledWith({
        where: { reporterMarket: 'BG', reporterId: USER_ID },
      });
    }
    for (const table of [
      'messagingStrike',
      'notification',
      'notificationDelivery',
      'notificationPreference',
      'pushDevice',
    ] as const) {
      expect(db[table].deleteMany).toHaveBeenCalledWith({ where: { userId: USER_ID } });
    }
    expect(db.userBlock.deleteMany).toHaveBeenCalledWith({ where: { blockerId: USER_ID } });
    // Aracılı sipariş sohbetindeki iletiler içeriksizleşir (Faz 6e).
    expect(db.orderMessage.updateMany).toHaveBeenCalledWith({
      where: { authorMarket: 'BG', authorId: USER_ID, redactedAt: null },
      data: { body: null, warnings: [], redactedAt: expect.any(Date) },
    });
    expect(db.conversation.findMany).toHaveBeenCalledWith({
      where: { sellerId: USER_ID },
      select: { id: true },
    });
    expect(storage.delete.mock.calls.map((c) => (c as unknown as [string])[0])).toEqual([
      'avatars/bg/u/a.png',
      'kyc/business/bg/u/d.pdf',
      'exports/bg/u/old.json',
      'public/listings/bg/l1/p1-320.webp',
      'public/listings/bg/l1/p1-800.webp',
      'public/listings/bg/l1/p1-1600.webp',
      'listing-videos/bg/l1/v1/video.mp4',
      'listing-videos/bg/l1/v1/poster.webp',
      'listing-videos/bg/l1/v1/frame-0.webp',
      'public/listings/bg/l1/v1-video.mp4',
      'public/listings/bg/l1/v1-poster.webp',
      'uploads/listings/bg/l2/u1',
      'support/bg/u/a.webp',
      'public/reviews/bg/o1/p1-320.webp',
      'public/reviews/bg/o1/p1-1600.webp',
    ]);
    const sent = (mail.sendInBackground.mock.calls[0] as unknown as [{ to: string }])[0];
    expect(sent.to).toBe('ivan@example.bg');
  });

  it('dosya silinemezse yine de tamamlanır', async () => {
    const { jobs, storage } = setup({
      user: fullUser({ profile: null, business: null, dataRequests: [] }),
    });
    storage.delete.mockRejectedValue(new Error('s3 down'));
    await expect(jobs.anonymize('BG', USER_ID)).resolves.toBe(true);
    const withFile = setup();
    withFile.storage.delete.mockRejectedValue(new Error('s3 down'));
    await expect(withFile.jobs.anonymize('BG', USER_ID)).resolves.toBe(true);
  });

  it('silme beklemeyen veya olmayan hesaba dokunmaz', async () => {
    expect(await setup({ user: null }).jobs.anonymize('BG', USER_ID)).toBe(false);
    const active = setup({ user: fullUser({ status: 'ACTIVE' }) });
    expect(await active.jobs.anonymize('BG', USER_ID)).toBe(false);
    expect(active.db.user.update).not.toHaveBeenCalled();
  });
});

describe('PrivacyJobs.sweep', () => {
  it('süresi dolan hesapları ve dışa aktarma dosyalarını her markette işler', async () => {
    const { jobs, storage, db } = setup({
      due: [{ id: USER_ID }],
      expired: [{ id: REQUEST_ID, fileKey: 'exports/x.json' }],
    });
    await expect(jobs.sweep(new Date())).resolves.toEqual({ anonymized: 1, expiredExports: 2 });
    expect(storage.delete).toHaveBeenCalledWith('exports/x.json');
    expect(db.dataRequest.update).toHaveBeenCalledWith({
      where: { id: REQUEST_ID },
      data: { fileKey: null },
    });
  });

  it('anonimleştirilemeyen hesap sayılmaz', async () => {
    const { jobs } = setup({ due: [{ id: USER_ID }], user: fullUser({ status: 'ACTIVE' }) });
    await expect(jobs.sweep()).resolves.toEqual({ anonymized: 0, expiredExports: 0 });
  });
});
