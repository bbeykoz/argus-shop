import { describe, expect, it, vi } from 'vitest';
import { rejection } from '../../test/kyc-helpers.js';
import type { AuthUser } from '../auth/auth.types.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { testEnv } from '../test-env.js';
import { StaffUsersService, USER_PAGE_SIZE } from './staff-users.service.js';

const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`;
const USER = id(1);
const ADMIN = id(2);
const NOW = new Date('2026-12-11T12:00:00Z');
const META = { ip: '127.0.0.1', userAgent: 'vitest' };
const admin: AuthUser = { userId: ADMIN, market: 'TR' } as AuthUser;
const pii = new PiiCrypto(testEnv());

function setup(options: { user?: Record<string, unknown> | null; actorMarkets?: string[] } = {}) {
  const user =
    options.user === null
      ? null
      : {
          id: USER,
          market: 'TR',
          locale: 'tr',
          type: 'INDIVIDUAL',
          status: 'ACTIVE',
          restrictedUntil: null,
          kycLevel: 1,
          emailEnc: pii.encrypt('TR', 'ali.veli@example.com'),
          emailVerifiedAt: NOW,
          phoneEnc: pii.encrypt('TR', '+905321234567'),
          phoneVerifiedAt: NOW,
          identityVerifiedAt: null,
          totpEnabledAt: NOW,
          createdAt: NOW,
          deletionScheduledFor: null,
          staffRoles: [],
          staffMarkets: [],
          profile: { displayName: 'Ali' },
          business: null,
          ...options.user,
        };
  const tx = { user: { update: vi.fn(async () => undefined) } };
  const db = {
    user: {
      findMany: vi.fn(async () => (user ? [user] : [])),
      findUnique: vi.fn(async (args: { where: { id: string } }) =>
        args.where.id === ADMIN ? { staffMarkets: options.actorMarkets ?? ['TR'] } : user,
      ),
    },
    listing: { count: vi.fn(async () => 2) },
    order: { count: vi.fn(async () => 1) },
    dispute: { count: vi.fn(async () => 0) },
    penalty: {
      findMany: vi.fn(async () => [
        { startsAt: NOW, endsAt: null, revokedAt: null, createdAt: NOW },
        { startsAt: NOW, endsAt: null, revokedAt: NOW, createdAt: NOW },
      ]),
    },
    $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  const audit = { record: vi.fn(async () => undefined) };
  const service = new StaffUsersService({ db: () => db } as never, pii, audit as never);
  return { service, db, tx, audit };
}

const whereOf = (db: ReturnType<typeof setup>['db']) =>
  (db.user.findMany.mock.calls[0] as unknown as [{ where: Record<string, unknown> }])[0].where;

describe('StaffUsersService.search', () => {
  it('sorgu türüne göre filtre: kimlik, e-posta, telefon, ad', async () => {
    const cases: [string, Record<string, unknown>][] = [
      [`tr_${USER}`, { id: USER }],
      [`bg_${USER}`, { id: { in: [] } }],
      [USER.toUpperCase(), { id: USER }],
      [' Ali.Veli@Example.com ', { emailHash: pii.hash('TR', 'email', 'ali.veli@example.com') }],
      ['0532 123 45 67', { phoneHash: pii.hash('TR', 'phone', '+905321234567') }],
      ['12345678', { id: { in: [] } }],
      ['al', { id: { in: [] } }],
      ['ali', { profile: { displayName: { contains: 'ali', mode: 'insensitive' } } }],
      ['', {}],
    ];
    for (const [q, expected] of cases) {
      const { service, db } = setup();
      await service.search('TR', { q, page: 0 });
      expect(whereOf(db)).toEqual(expected);
    }
  });

  it('durum ve personel filtresi, sayfalama, maskeli e-posta', async () => {
    const { service, db } = setup();
    const result = await service.search('TR', { status: 'BANNED', staffOnly: true, page: 2 });
    expect(whereOf(db)).toEqual({ status: 'BANNED', staffRoles: { isEmpty: false } });
    expect(db.user.findMany.mock.calls[0]).toMatchObject([
      { skip: 2 * USER_PAGE_SIZE, take: USER_PAGE_SIZE + 1 },
    ]);
    expect(result).toEqual({
      hasMore: false,
      items: [
        expect.objectContaining({
          id: USER,
          publicId: `tr_${USER}`,
          displayName: 'Ali',
          email: 'al******@example.com',
        }),
      ],
    });
  });

  it('silinmiş hesabın e-postası çözülmez', async () => {
    const { service } = setup({ user: { status: 'DELETED', emailEnc: 'anonim' } });
    const result = await service.search('TR', { page: 0 });
    expect(result.items[0]).toMatchObject({ email: null });
  });
});

describe('StaffUsersService.detail', () => {
  it('maskeli iletişim, sayılar ve denetim kaydı', async () => {
    const { service, audit } = setup();
    const detail = await service.detail('TR', USER, admin, META, NOW);
    expect(detail).toMatchObject({
      email: 'al******@example.com',
      phone: '+90********67',
      twoFactorEnabled: true,
      counts: { listings: 2, ordersAsBuyer: 1, penalties: 2, activePenalties: 1 },
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.anything(),
      'TR',
      expect.objectContaining({ action: 'staff.user_viewed', actorId: ADMIN, targetId: USER }),
    );
  });

  it('silinmiş hesapta iletişim yok; kurumsal özet', async () => {
    const { service } = setup({
      user: {
        status: 'DELETED',
        phoneEnc: null,
        business: { status: 'PENDING', legalName: 'X Ltd.', submittedAt: NOW, reviewedAt: null },
      },
    });
    const detail = await service.detail('TR', USER, admin, META, NOW);
    expect(detail).toMatchObject({
      email: null,
      phone: null,
      business: { status: 'PENDING', submittedAt: NOW.toISOString(), reviewedAt: null },
    });
  });

  it('geçersiz kimlik veya kullanıcı yoksa 404', async () => {
    expect((await rejection(setup().service.detail('TR', 'x', admin, META))).getStatus()).toBe(404);
    const missing = setup({ user: null });
    expect((await rejection(missing.service.detail('TR', USER, admin, META))).getStatus()).toBe(
      404,
    );
  });
});

describe('StaffUsersService.setRoles', () => {
  it('rol ve yönetilen marketler yazılır, öncekiyle denetlenir', async () => {
    const { service, tx, audit } = setup({
      user: { staffRoles: ['MODERATOR'], staffMarkets: ['TR', 'BG'] },
    });
    const result = await service.setRoles(
      'TR',
      USER,
      { roles: ['FINANCE', 'FINANCE'], markets: ['TR'] },
      admin,
      META,
    );
    // Yönetici yalnızca TR'yi yönetir: BG yetkisi korunur.
    expect(result).toEqual({ staffRoles: ['FINANCE'], staffMarkets: ['BG', 'TR'] });
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: USER },
      data: { staffRoles: ['FINANCE'], staffMarkets: ['BG', 'TR'] },
    });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      'TR',
      expect.objectContaining({
        action: 'staff.role_granted',
        metadata: expect.objectContaining({
          previousRoles: ['MODERATOR'],
          previousMarkets: ['TR', 'BG'],
          via: 'panel',
        }),
      }),
    );
  });

  it('rol kaldırılınca marketler boşalır; askıdaki hesaptan da kaldırılabilir', async () => {
    const { service } = setup({
      user: { status: 'SUSPENDED', staffRoles: ['RISK'], staffMarkets: ['TR'] },
    });
    await expect(
      service.setRoles('TR', USER, { roles: [], markets: ['TR'] }, admin, META),
    ).resolves.toEqual({ staffRoles: [], staffMarkets: [] });
  });

  it('kurallar: kendi rolü, market yetkisi, etkin hesap, 2FA, en az bir market', async () => {
    const cases: [Parameters<typeof setup>[0], string, unknown, string][] = [
      [{}, ADMIN, { roles: ['RISK'], markets: ['TR'] }, 'staff.errors.selfRoles'],
      [{}, USER, { roles: ['RISK'], markets: ['BG'] }, 'staff.errors.marketForbidden'],
      [
        { user: { status: 'BANNED' } },
        USER,
        { roles: ['RISK'], markets: ['TR'] },
        'staff.errors.userNotActive',
      ],
      [
        { user: { totpEnabledAt: null } },
        USER,
        { roles: ['RISK'], markets: ['TR'] },
        'staff.errors.twoFactorRequired',
      ],
      [{}, USER, { roles: ['RISK'], markets: [] }, 'staff.errors.marketsRequired'],
      [{ user: null }, USER, { roles: [], markets: [] }, 'common.errors.notFound'],
      [{}, 'x', { roles: [], markets: [] }, 'common.errors.notFound'],
    ];
    for (const [options, target, input, key] of cases) {
      const { service } = setup(options);
      const error = await rejection(service.setRoles('TR', target, input as never, admin, META));
      expect(error.key).toBe(key);
    }
  });
});
