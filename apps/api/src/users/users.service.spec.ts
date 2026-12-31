import { authFor, meta, rejection, USER_ID } from '../../test/kyc-helpers.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { testEnv } from '../test-env.js';
import { UsersService } from './users.service.js';

const pii = new PiiCrypto(testEnv());
const auth = authFor('BG');
const PREFIX = `avatars/bg/${USER_ID}/`;
const createdAt = new Date('2026-01-01T00:00:00Z');

function userRow(overrides: Record<string, unknown> = {}) {
  return {
    id: USER_ID,
    market: 'BG',
    locale: 'tr',
    emailEnc: pii.encrypt('BG', 'ayse@example.bg'),
    emailVerifiedAt: createdAt,
    phoneEnc: pii.encrypt('BG', '+359888123456'),
    phoneVerifiedAt: createdAt,
    totpEnabledAt: null,
    identityVerifiedAt: null,
    type: 'INDIVIDUAL',
    kycLevel: 1,
    status: 'ACTIVE',
    deletionScheduledFor: null,
    staffRoles: [],
    staffMarkets: [],
    profile: { displayName: 'Ayşe', bio: null, avatarKey: null },
    createdAt,
    ...overrides,
  };
}

function setup(
  record: unknown,
  objects: Record<string, { contentType: string; size: number }> = {},
) {
  const facts = {
    createdAt,
    emailVerifiedAt: createdAt,
    phoneVerifiedAt: createdAt,
    identityVerifiedAt: null,
    totpEnabledAt: null,
    kycLevel: 1,
    business: null,
    _count: { bankAccounts: 0 },
  };
  const db = {
    user: {
      findUnique: vi.fn(async () => record),
      findUniqueOrThrow: vi.fn(async () => facts),
      update: vi.fn(async () => ({})),
    },
    profile: {
      upsert: vi.fn(async () => ({})),
      update: vi.fn(async () => ({})),
      findUnique: vi.fn(async () => (record as { profile?: unknown } | null)?.profile ?? null),
    },
    // Yayımlanmış yasal metin yok: yeniden onay beklenmez.
    legalDocument: { findFirst: vi.fn(async () => null) },
    store: {
      findUnique: vi.fn(async (): Promise<{ slug: string; name: string } | null> => null),
    },
    storeSubscription: { count: vi.fn(async () => 0) },
    sellerFollow: { count: vi.fn(async () => 7) },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };
  const storage = {
    createUpload: vi.fn(async (key: string) => ({
      key,
      uploadUrl: 'u',
      headers: {},
      expiresIn: 600,
    })),
    head: vi.fn(async (key: string) => objects[key]),
    delete: vi.fn(async () => undefined),
    createDownload: vi.fn(async (key: string) => `https://s3.test/${key}?sig`),
  };
  const audit = { record: vi.fn(async () => undefined) };
  const databases = { db: vi.fn(() => db) };
  const stats = {
    forSeller: vi.fn(async () => ({
      windowDays: 90,
      totalSales: 40,
      completedSales: 12,
      successRate: 0.923,
      digitalDeliveryMinutes: 4,
      shippingMinutes: null,
    })),
  };
  const presence = {
    status: vi.fn(async () => ({ online: true, lastSeenAt: null })),
    visibilityChanged: vi.fn(async () => undefined),
  };
  const reviews = {
    forSeller: vi.fn(async () => ({ average: null, count: 0, distribution: [0, 0, 0, 0, 0] })),
  };
  const service = new UsersService(
    databases as never,
    pii,
    storage as never,
    audit as never,
    stats as never,
    presence as never,
    reviews as never,
  );
  return { service, db, storage, audit, databases, stats, presence, reviews };
}

describe('UsersService.me', () => {
  it('kendi hesabını çözülmüş e-posta, rozetler ve güven puanıyla döner', async () => {
    const { service, databases } = setup(userRow());
    const me = await service.me(auth);
    expect(me).toMatchObject({
      id: `bg_${USER_ID}`,
      email: 'ayse@example.bg',
      phone: '+359888123456',
      phoneVerified: true,
      displayName: 'Ayşe',
      bio: null,
      avatarUrl: null,
      deletionScheduledFor: null,
      pendingConsents: [],
      badges: ['phoneVerified'],
      staffRoles: [],
      staffMarkets: [],
    });
    expect(me.trustScore).toBeGreaterThanOrEqual(25);
    expect(databases.db).toHaveBeenCalledWith('BG');
  });

  it('personel rolleri ve marketleri; etkin olmayan hesapta boş', async () => {
    const staff = { staffRoles: ['CATALOG_ADMIN'], staffMarkets: ['TR', 'BG'] };
    await expect(setup(userRow(staff)).service.me(auth)).resolves.toMatchObject(staff);
    await expect(
      setup(userRow({ ...staff, status: 'SUSPENDED' })).service.me(auth),
    ).resolves.toMatchObject({ staffRoles: [], staffMarkets: [] });
  });

  it('kısıtlama ve askının bitişi; kalıcı kapatmada ve etkin hesapta yok (Faz 7h)', async () => {
    const until = new Date('2027-01-10T00:00:00Z');
    const me = (status: string, restrictedUntil: Date | null) =>
      setup(userRow({ status, restrictedUntil })).service.me(auth);
    expect((await me('SUSPENDED', until)).statusUntil).toBe(until.toISOString());
    expect((await me('RESTRICTED', null)).statusUntil).toBeNull();
    expect((await me('BANNED', until)).statusUntil).toBeNull();
    expect((await me('ACTIVE', null)).statusUntil).toBeNull();
  });

  it('telefonsuz, profilsiz ve silme bekleyen hesap', async () => {
    const scheduled = new Date('2027-01-06T00:00:00Z');
    const { service } = setup(
      userRow({
        phoneEnc: null,
        profile: null,
        status: 'PENDING_DELETION',
        deletionScheduledFor: scheduled,
      }),
    );
    await expect(service.me(auth)).resolves.toMatchObject({
      phone: null,
      displayName: null,
      deletionScheduledFor: scheduled.toISOString(),
    });
  });

  it('avatar varsa imzalı adres', async () => {
    const { service } = setup(
      userRow({ profile: { displayName: 'A', bio: 'b', avatarKey: `${PREFIX}a.png` } }),
    );
    expect((await service.me(auth)).avatarUrl).toBe(`https://s3.test/${PREFIX}a.png?sig`);
  });

  it('bulunamayan veya silinmiş hesapta 401', async () => {
    expect((await rejection(setup(null).service.me(auth))).key).toBe('common.errors.unauthorized');
    expect((await rejection(setup({ status: 'DELETED' }).service.me(auth))).key).toBe(
      'common.errors.unauthorized',
    );
  });
});

describe('UsersService.updateProfile', () => {
  it('ad, biyografi ve dili günceller; boş biyografi silinir', async () => {
    const { service, db, audit } = setup(userRow());
    await service.updateProfile(auth, { displayName: 'Ayşe Y.', bio: '', locale: 'bg' }, meta);
    expect(db.user.update).toHaveBeenCalledWith({ where: { id: USER_ID }, data: { locale: 'bg' } });
    expect(db.profile.upsert).toHaveBeenCalledWith({
      where: { userId: USER_ID },
      create: { userId: USER_ID, displayName: 'Ayşe Y.', bio: null },
      update: { displayName: 'Ayşe Y.', bio: null },
    });
    expect(audit.record).toHaveBeenCalled();
  });

  it('yalnızca dil: profil satırına dokunmaz; yalnızca biyografi: boş adla oluşturur', async () => {
    const first = setup(userRow());
    await first.service.updateProfile(auth, { locale: 'en' }, meta);
    expect(first.db.profile.upsert).not.toHaveBeenCalled();
    const second = setup(userRow());
    await second.service.updateProfile(auth, { bio: 'Merhaba' }, meta);
    expect(second.db.profile.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: { userId: USER_ID, displayName: '', bio: 'Merhaba' } }),
    );
    expect(second.db.user.update).not.toHaveBeenCalled();
  });

  it('çevrimiçi durumu ayarı profilde saklanır ve izleyenlere duyurulur', async () => {
    const { service, db, presence } = setup(userRow());
    await service.updateProfile(auth, { showOnlineStatus: false }, meta);
    expect(db.profile.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: { showOnlineStatus: false } }),
    );
    expect(presence.visibilityChanged).toHaveBeenCalledWith(`bg_${USER_ID}`, false);
  });

  it('silme bekleyen hesap düzenlenemez (409)', async () => {
    const { service } = setup(userRow({ status: 'PENDING_DELETION' }));
    expect((await rejection(service.updateProfile(auth, { bio: 'x' }, meta))).key).toBe(
      'profile.errors.deletionPending',
    );
  });
});

describe('UsersService avatar', () => {
  it('yükleme adresi kullanıcının önekinde; tür ve boyut denetlenir', async () => {
    const { service, storage } = setup(userRow());
    await service.createAvatarUpload(auth, 'image/webp', 1000);
    const key = (storage.createUpload.mock.calls[0] as unknown as [string])[0];
    expect(key.startsWith(PREFIX) && key.endsWith('.webp')).toBe(true);
    const big = await rejection(service.createAvatarUpload(auth, 'image/png', 5 * 1024 * 1024 + 1));
    expect(big.key).toBe('profile.errors.invalidAvatar');
    expect(big.details.values).toEqual({ megabytes: 5 });
    expect((await rejection(service.createAvatarUpload(auth, 'image/gif' as never, 10))).key).toBe(
      'profile.errors.invalidAvatar',
    );
  });

  it('yüklenen fotoğrafı bağlar ve eskisini siler', async () => {
    const key = `${PREFIX}new.png`;
    const { service, db, storage } = setup(
      userRow({ profile: { displayName: 'A', bio: null, avatarKey: `${PREFIX}old.png` } }),
      { [key]: { contentType: 'image/png', size: 100 } },
    );
    await service.setAvatar(auth, key, meta);
    expect(db.profile.update).toHaveBeenCalledWith({
      where: { userId: USER_ID },
      data: { avatarKey: key },
    });
    expect(storage.delete).toHaveBeenCalledWith(`${PREFIX}old.png`);
  });

  it('başka önek, alt klasör, yüklenmemiş veya geçersiz dosya reddedilir', async () => {
    const { service } = setup(userRow(), {
      [`${PREFIX}x.png`]: { contentType: 'text/html', size: 1 },
      [`${PREFIX}big.png`]: { contentType: 'image/png', size: 6 * 1024 * 1024 },
    });
    for (const key of ['avatars/bg/other/a.png', `${PREFIX}a/b.png`, `${PREFIX}missing.png`]) {
      expect((await rejection(service.setAvatar(auth, key, meta))).key).toBe(
        'profile.errors.avatarMissing',
      );
    }
    expect((await rejection(service.setAvatar(auth, `${PREFIX}x.png`, meta))).key).toBe(
      'profile.errors.invalidAvatar',
    );
    expect((await rejection(service.setAvatar(auth, `${PREFIX}big.png`, meta))).key).toBe(
      'profile.errors.invalidAvatar',
    );
  });

  it('kaldırınca dosya silinir; avatar yoksa silme çağrılmaz', async () => {
    const withAvatar = setup(
      userRow({ profile: { displayName: 'A', bio: null, avatarKey: `${PREFIX}a.png` } }),
    );
    await withAvatar.service.removeAvatar(auth, meta);
    expect(withAvatar.storage.delete).toHaveBeenCalledWith(`${PREFIX}a.png`);
    const without = setup(userRow());
    await without.service.removeAvatar(auth, meta);
    expect(without.storage.delete).not.toHaveBeenCalled();
  });
});

describe('UsersService.summaries', () => {
  it('market başına tek sorgu; girdi sırası, avatar adresi ve kapalı hesap', async () => {
    const { service, db, databases } = setup(null);
    const OTHER = '0193a5b2-7c1e-7f00-8a00-000000000077';
    const MISSING = '0193a5b2-7c1e-7f00-8a00-000000000078';
    const findMany = vi.fn(async (args: { where: { id: { in: string[] } } }) =>
      [
        { id: USER_ID, profile: { displayName: 'Ayşe', avatarKey: 'avatars/bg/a.webp' } },
        { id: OTHER, profile: null },
      ].filter((row) => args.where.id.in.includes(row.id)),
    );
    Object.assign(db.user, { findMany });
    const result = await service.summaries([
      { market: 'BG', userId: MISSING },
      { market: 'BG', userId: USER_ID },
      { market: 'TR', userId: OTHER },
      { market: 'BG', userId: USER_ID },
    ]);
    expect(result).toEqual([
      { id: `bg_${MISSING}`, market: 'BG', displayName: '', avatarUrl: null, available: false },
      {
        id: `bg_${USER_ID}`,
        market: 'BG',
        displayName: 'Ayşe',
        avatarUrl: 'https://s3.test/avatars/bg/a.webp?sig',
        available: true,
      },
      { id: `tr_${OTHER}`, market: 'TR', displayName: '', avatarUrl: null, available: true },
      {
        id: `bg_${USER_ID}`,
        market: 'BG',
        displayName: 'Ayşe',
        avatarUrl: 'https://s3.test/avatars/bg/a.webp?sig',
        available: true,
      },
    ]);
    expect(databases.db).toHaveBeenCalledWith('BG');
    expect(databases.db).toHaveBeenCalledWith('TR');
    expect(findMany).toHaveBeenCalledTimes(2);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: [MISSING, USER_ID] }, status: { in: ['ACTIVE', 'RESTRICTED'] } },
      }),
    );
  });
});

describe('UsersService.publicProfile', () => {
  it('kişisel veri olmadan açık profil', async () => {
    const { service } = setup(userRow());
    const profile = await service.publicProfile(`bg_${USER_ID}`);
    expect(profile).toMatchObject({
      id: `bg_${USER_ID}`,
      market: 'BG',
      displayName: 'Ayşe',
      memberSince: createdAt.toISOString(),
      badges: ['phoneVerified'],
      stats: {
        windowDays: 90,
        totalSales: 40,
        completedSales: 12,
        successRate: 0.923,
        digitalDeliveryMinutes: 4,
        shippingMinutes: null,
        rating: null,
        reviewCount: 0,
        level: 'silver',
      },
      presence: { online: true, lastSeenAt: null },
      store: null,
      followers: 7,
      awayUntil: null,
    });
    expect(JSON.stringify(profile)).not.toContain('example.bg');
  });

  it('mağaza yalnızca etkin abonelikte döner', async () => {
    const { service, db } = setup(userRow());
    db.store.findUnique.mockResolvedValue({ slug: 'ayse-butik', name: 'Ayşe Butik' });
    expect((await service.publicProfile(`bg_${USER_ID}`)).store).toBeNull();
    db.storeSubscription.count.mockResolvedValue(1);
    expect((await service.publicProfile(`bg_${USER_ID}`)).store).toEqual({
      slug: 'ayse-butik',
      name: 'Ayşe Butik',
    });
    expect(db.storeSubscription.count).toHaveBeenCalledWith({
      where: expect.objectContaining({ cancelledAt: null, endsAt: { gt: expect.any(Date) } }),
    });
  });

  it('çevrimiçi durumunu gizleyen satıcıda durum null ve sorgulanmaz', async () => {
    const row = userRow();
    const { service, presence } = setup({
      ...row,
      profile: { ...(row.profile as object), showOnlineStatus: false },
    });
    expect((await service.publicProfile(`bg_${USER_ID}`)).presence).toBeNull();
    expect(presence.status).not.toHaveBeenCalled();
  });

  it('tatildeyse dönüş anı döner; geçmişse dönmez (ADR-0136)', async () => {
    const awayUntil = new Date(Date.now() + 86_400_000);
    const view = (value: Date) =>
      setup(userRow({ awayUntil: value })).service.publicProfile(`bg_${USER_ID}`);
    expect((await view(awayUntil)).awayUntil).toBe(awayUntil.toISOString());
    expect((await view(new Date(Date.now() - 1))).awayUntil).toBeNull();
  });

  it('profilsiz hesapta boş ad', async () => {
    const { service } = setup(userRow({ profile: null }));
    expect((await service.publicProfile(`bg_${USER_ID}`)).displayName).toBe('');
  });

  it('geçersiz kimlik, yok, silme bekleyen ve askıdaki hesap 404', async () => {
    expect((await rejection(setup(userRow()).service.publicProfile('x'))).key).toBe(
      'common.errors.notFound',
    );
    expect((await rejection(setup(null).service.publicProfile(`bg_${USER_ID}`))).key).toBe(
      'common.errors.notFound',
    );
    for (const status of ['PENDING_DELETION', 'SUSPENDED', 'DELETED']) {
      expect(
        (await rejection(setup(userRow({ status })).service.publicProfile(`bg_${USER_ID}`))).key,
      ).toBe('common.errors.notFound');
    }
  });
});
