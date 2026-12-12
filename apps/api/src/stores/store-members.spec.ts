import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { encodeId } from '@argus/types';
import { firstValueFrom, of } from 'rxjs';
import { memoryRouter } from '../../test/memory-db.js';
import { rejection } from '../../test/kyc-helpers.js';
import type { AuthUser } from '../auth/auth.types.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import type { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { StoreActivityInterceptor, targetOf } from './store-activity.interceptor.js';
import { Delegable, StoreDelegationGuard } from './store-delegation.js';
import {
  hashInviteCode,
  newInviteCode,
  normalizeInviteCode,
  StoreMembersService,
} from './store-members.service.js';

const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`;
const OWNER = id(1);
const EMP = id(2);
const EMP2 = id(3);
const STRANGER = id(4);
const META = { ip: '203.0.113.5', userAgent: 'test' };
const NOW = new Date('2027-02-01T00:00:00Z');
const DAY = 86_400_000;

const auth = (userId: string): AuthUser => ({
  userId,
  publicId: encodeId('TR', userId),
  market: 'TR',
  sessionId: `s-${userId.slice(-2)}`,
});

async function setup(options: { plan?: string | null; ownerStatus?: string } = {}) {
  const { dbs, router } = memoryRouter();
  const databases = router as unknown as DatabaseRouter;
  const db = dbs.TR;
  const audit = { record: vi.fn(async () => undefined) };
  const realtime = { disconnectMember: vi.fn() };
  const service = new StoreMembersService(
    databases,
    audit as never,
    realtime as unknown as RealtimePublisher,
  );
  for (const [userId, name] of [
    [OWNER, 'Galeri Sahibi'],
    [EMP, 'Ayşe'],
    [EMP2, 'Mehmet'],
    [STRANGER, 'Yabancı'],
  ] as const) {
    await db.user.create({
      data: {
        id: userId,
        status: userId === OWNER ? (options.ownerStatus ?? 'ACTIVE') : 'ACTIVE',
        kycLevel: 1,
      },
    });
    await db.profile.create({ data: { userId, displayName: name } });
  }
  await db.store.create({ data: { userId: OWNER, slug: 'galeri', name: 'Galeri' } });
  if (options.plan !== null) {
    await db.storeSubscription.create({
      data: {
        userId: OWNER,
        plan: options.plan ?? 'epinDealer',
        startsAt: new Date(NOW.getTime() - DAY),
        endsAt: new Date(NOW.getTime() + 30 * DAY),
        renewMonths: 1,
      },
    });
  }
  const guard = new StoreDelegationGuard(new Reflector(), databases);
  return { db, service, audit, realtime, guard };
}

type Setup = Awaited<ReturnType<typeof setup>>;

/** Sahip davet eder, çalışan katılır. */
async function hire(s: Setup, userId: string, at = NOW) {
  const { code } = await s.service.invite(auth(OWNER), META, at);
  await s.service.join(auth(userId), code.toLowerCase(), META, at);
}

describe('davet kodu', () => {
  it('okunaklı gruplar; yazım farkları sadeleşir; geçersiz karakter reddedilir', () => {
    const code = newInviteCode();
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
    const plain = code.replaceAll('-', '');
    expect(normalizeInviteCode(` ${code.toLowerCase()} `)).toBe(plain);
    expect(normalizeInviteCode('ABCD-EFGH-IJKL')).toBeNull();
    expect(normalizeInviteCode('ABCD')).toBeNull();
    expect(hashInviteCode(plain)).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('StoreMembersService', () => {
  it('davet, katılım, ekip ekranı, koltuk sınırı (bekleyen davet de sayar)', async () => {
    const s = await setup();
    const invite = await s.service.invite(auth(OWNER), META, NOW);
    expect(invite.expiresAt).toBe(new Date(NOW.getTime() + 7 * DAY).toISOString());
    // Yalnızca özeti saklanır.
    expect(s.db.storeInvite.rows[0]!.codeHash).toBe(
      hashInviteCode(normalizeInviteCode(invite.code)!),
    );
    expect(await s.service.join(auth(EMP), invite.code, META, NOW)).toEqual({
      owner: encodeId('TR', OWNER),
    });
    // Kod tek kullanımlık.
    const reused = await rejection(s.service.join(auth(EMP2), invite.code, META, NOW));
    expect([reused.getStatus(), reused.key]).toEqual([422, 'profile.errors.storeInviteInvalid']);

    await s.service.invite(auth(OWNER), META, NOW);
    await s.service.invite(auth(OWNER), META, NOW);
    // e-pin bayisi: 3 koltuk = 1 çalışan + 2 bekleyen davet.
    const full = await rejection(s.service.invite(auth(OWNER), META, NOW));
    expect([full.getStatus(), full.key]).toEqual([409, 'profile.errors.storeSeatsFull']);

    const team = await s.service.team(auth(OWNER), NOW);
    expect(team.seats).toEqual({ limit: 3, used: 3 });
    expect(team.members).toEqual([
      { id: encodeId('TR', EMP), name: 'Ayşe', joinedAt: NOW.toISOString(), active: true },
    ]);
    expect(team.invites).toHaveLength(2);

    // Davet geri alınır; başkasının daveti ve bozuk kimlik 404.
    await s.service.revokeInvite(auth(OWNER), team.invites[0]!.id, META);
    expect((await s.service.team(auth(OWNER), NOW)).seats.used).toBe(2);
    for (const bad of [team.invites[1]!.id, 'bozuk']) {
      const who = bad === 'bozuk' ? OWNER : STRANGER;
      expect((await rejection(s.service.revokeInvite(auth(who), bad, META))).getStatus()).toBe(404);
    }
    expect(s.audit.record).toHaveBeenCalledWith(
      expect.anything(),
      'TR',
      expect.objectContaining({ action: 'store.member_joined', actorId: EMP, targetId: OWNER }),
    );
  });

  it('kendi daveti, süresi dolmuş kod, tekrar üyelik, mağazasız davet', async () => {
    const s = await setup();
    const own = await s.service.invite(auth(OWNER), META, NOW);
    expect((await rejection(s.service.join(auth(OWNER), own.code, META, NOW))).key).toBe(
      'profile.errors.storeInviteInvalid',
    );
    const later = new Date(NOW.getTime() + 8 * DAY);
    expect((await rejection(s.service.join(auth(EMP), own.code, META, later))).key).toBe(
      'profile.errors.storeInviteInvalid',
    );
    expect((await rejection(s.service.join(auth(EMP), 'kısa', META, NOW))).getStatus()).toBe(422);
    await hire(s, EMP);
    const second = await s.service.invite(auth(OWNER), META, NOW);
    const exists = await rejection(s.service.join(auth(EMP), second.code, META, NOW));
    expect([exists.getStatus(), exists.key]).toEqual([409, 'profile.errors.storeMemberExists']);
    expect((await rejection(s.service.invite(auth(STRANGER), META, NOW))).key).toBe(
      'profile.errors.storeRequired',
    );
  });

  it('abonelik yoksa koltuk yok: davet ve katılım reddedilir', async () => {
    const s = await setup({ plan: null });
    expect((await rejection(s.service.invite(auth(OWNER), META, NOW))).key).toBe(
      'profile.errors.storeSeatsFull',
    );
    // Davet sonrası abonelik biterse katılım da reddedilir.
    const s2 = await setup();
    const { code } = await s2.service.invite(auth(OWNER), META, new Date(NOW.getTime() + 25 * DAY));
    const after = new Date(NOW.getTime() + 31 * DAY);
    const error = await rejection(s2.service.join(auth(EMP), code, META, after));
    expect(error.key).toBe('profile.errors.storeSeatsFull');
    expect(s2.db.storeMember.rows).toHaveLength(0);
  });

  it('üyelikler, ayrılma ve çıkarma bağlantıları keser', async () => {
    const s = await setup();
    await hire(s, EMP);
    await hire(s, EMP2, new Date(NOW.getTime() + 1000));
    expect(await s.service.memberships(auth(EMP), NOW)).toEqual({
      items: [
        {
          owner: encodeId('TR', OWNER),
          store: { slug: 'galeri', name: 'Galeri' },
          joinedAt: NOW.toISOString(),
          active: true,
        },
      ],
    });
    await s.service.leave(auth(EMP), encodeId('TR', OWNER), META);
    expect(s.realtime.disconnectMember).toHaveBeenCalledWith(encodeId('TR', OWNER), EMP);
    expect(
      (await rejection(s.service.leave(auth(EMP), encodeId('TR', OWNER), META))).getStatus(),
    ).toBe(404);
    await s.service.remove(auth(OWNER), encodeId('TR', EMP2), META);
    expect(s.realtime.disconnectMember).toHaveBeenLastCalledWith(encodeId('TR', OWNER), EMP2);
    expect(s.db.storeMember.rows).toHaveLength(0);
    expect((await rejection(s.service.remove(auth(OWNER), 'bozuk', META))).getStatus()).toBe(404);
    expect((await s.service.memberships(auth(EMP), NOW)).items).toEqual([]);
  });

  it('etkinlik kaydı: yeniden eskiye, çalışan adıyla, sayfalı', async () => {
    const s = await setup();
    const listing = id(50);
    const conversation = id(60);
    for (let n = 0; n < 21; n += 1) {
      await s.db.storeActivity.create({
        data: {
          ownerId: OWNER,
          actorId: EMP,
          action: n === 20 ? 'message.sent' : 'listing.updated',
          targetId: n === 20 ? conversation : listing,
          createdAt: new Date(NOW.getTime() + n * 1000),
        },
      });
    }
    await s.db.storeActivity.create({
      data: { ownerId: STRANGER, actorId: EMP, action: 'listing.created', targetId: null },
    });
    const first = await s.service.activity(auth(OWNER), 0);
    expect(first.hasMore).toBe(true);
    expect(first.items).toHaveLength(20);
    expect(first.items[0]).toMatchObject({
      actor: { id: encodeId('TR', EMP), name: 'Ayşe' },
      action: 'message.sent',
      target: encodeId('TR', conversation),
    });
    expect(first.items[1]).toMatchObject({ action: 'listing.updated', target: listing });
    const second = await s.service.activity(auth(OWNER), 1);
    expect([second.items.length, second.hasMore]).toEqual([1, false]);
    expect((await s.service.activity(auth(STRANGER), 0)).items[0]!.target).toBeNull();
  });
});

class Endpoints {
  @Delegable('listing.updated')
  write() {}

  @Delegable()
  read() {}

  ownerOnly() {}
}

function http(handler: keyof Endpoints, request: Record<string, unknown>): ExecutionContext {
  return {
    getType: () => 'http',
    getHandler: () => Endpoints.prototype[handler],
    getClass: () => Endpoints,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('StoreDelegationGuard', () => {
  const actAs = (request: { authUser?: AuthUser }, header: unknown = encodeId('TR', OWNER)) => ({
    ...request,
    headers: header === null ? {} : { 'x-act-as': header },
  });

  it('başlık yoksa dokunmaz; varsa sahip kimliğiyle sürer, çalışan actorId olur', async () => {
    const s = await setup();
    await hire(s, EMP);
    const plain = actAs({ authUser: auth(EMP) }, null);
    expect(await s.guard.canActivate(http('ownerOnly', plain))).toBe(true);
    expect(plain.authUser).toEqual(auth(EMP));

    const request = actAs({ authUser: auth(EMP) });
    expect(await s.guard.canActivate(http('write', request))).toBe(true);
    expect(request.authUser).toEqual({
      userId: OWNER,
      publicId: encodeId('TR', OWNER),
      market: 'TR',
      sessionId: auth(EMP).sessionId,
      actorId: EMP,
    });
    // Oturumsuz (herkese açık) istekte başlık yok sayılır.
    expect(await s.guard.canActivate(http('write', actAs({})))).toBe(true);
  });

  it('işaretsiz uç, üye olmayan, bozuk veya kendi kimliği 403', async () => {
    const s = await setup();
    await hire(s, EMP);
    const notAllowed = await rejection(
      s.guard.canActivate(http('ownerOnly', actAs({ authUser: auth(EMP) }))),
    );
    expect([notAllowed.getStatus(), notAllowed.key]).toEqual([
      403,
      'profile.errors.storeActionNotAllowed',
    ]);
    for (const [who, header] of [
      [STRANGER, encodeId('TR', OWNER)],
      [EMP, 'bozuk'],
      [EMP, encodeId('BG', OWNER)],
      [EMP, ['a', 'b']],
      [OWNER, encodeId('TR', OWNER)],
    ] as const) {
      const error = await rejection(
        s.guard.canActivate(http('read', actAs({ authUser: auth(who) }, header))),
      );
      expect(error.key).toBe('profile.errors.storeMemberInvalid');
    }
  });

  it('abonelik bitince, koltuk azalınca, hesaplar etkin değilken 403', async () => {
    const s = await setup({ plan: 'epinDealer' });
    await hire(s, EMP);
    await hire(s, EMP2, new Date(NOW.getTime() + 1000));
    const ok = actAs({ authUser: auth(EMP2) });
    expect(await s.guard.resolve(auth(EMP2), ok.headers['x-act-as'], NOW)).toMatchObject({
      actorId: EMP2,
    });
    // Abonelik bitti: koltuk yok.
    const later = new Date(NOW.getTime() + 31 * DAY);
    expect((await rejection(s.guard.resolve(auth(EMP), encodeId('TR', OWNER), later))).key).toBe(
      'profile.errors.storeMemberInvalid',
    );

    // Koltuk 1'e inerse ilk katılan kalır.
    const plans = (await import('@argus/config')).getMarketConfig('TR').stores.plans;
    const epin = plans.find((p) => p.code === 'epinDealer')!;
    const seats = epin.seats;
    try {
      (epin as { seats: number }).seats = 1;
      expect(await s.guard.resolve(auth(EMP), encodeId('TR', OWNER), NOW)).toMatchObject({
        actorId: EMP,
      });
      expect((await rejection(s.guard.resolve(auth(EMP2), encodeId('TR', OWNER), NOW))).key).toBe(
        'profile.errors.storeMemberInvalid',
      );
    } finally {
      (epin as { seats: number }).seats = seats;
    }

    await s.db.user.update({ where: { id: EMP }, data: { status: 'SUSPENDED' } });
    expect((await rejection(s.guard.resolve(auth(EMP), encodeId('TR', OWNER), NOW))).key).toBe(
      'profile.errors.storeMemberInvalid',
    );
    const deleting = await setup({ ownerStatus: 'PENDING_DELETION' });
    await deleting.db.storeMember.create({ data: { ownerId: OWNER, userId: EMP } });
    expect(
      (await rejection(deleting.guard.resolve(auth(EMP), encodeId('TR', OWNER), NOW))).key,
    ).toBe('profile.errors.storeMemberInvalid');
  });

  it('temsil zaten çözülmüşse yeniden temsil edilemez; websocket isteği dokunulmaz', async () => {
    const s = await setup();
    const delegated = { ...auth(OWNER), actorId: EMP };
    expect(
      (await rejection(s.guard.canActivate(http('read', actAs({ authUser: delegated }))))).key,
    ).toBe('profile.errors.storeActionNotAllowed');
    const ws = { getType: () => 'ws' } as unknown as ExecutionContext;
    expect(await s.guard.canActivate(ws)).toBe(true);
  });
});

describe('StoreActivityInterceptor', () => {
  function run(
    s: Setup,
    handler: keyof Endpoints,
    authUser: AuthUser | undefined,
    params: Record<string, string>,
    body: unknown,
  ) {
    const interceptor = new StoreActivityInterceptor(new Reflector(), {
      db: () => s.db,
    } as unknown as DatabaseRouter);
    return firstValueFrom(
      interceptor.intercept(http(handler, { authUser, params }), { handle: () => of(body) }),
    );
  }

  it('çalışanın yazma işlemi kaydedilir; okuma, kendi adına ve işaretsiz uç kaydedilmez', async () => {
    const s = await setup();
    const delegated: AuthUser = { ...auth(OWNER), actorId: EMP };
    const listing = id(50);
    expect(await run(s, 'write', delegated, { id: listing }, { ok: true })).toEqual({ ok: true });
    await run(s, 'write', delegated, {}, { id: encodeId('TR', id(60)) });
    await run(s, 'write', delegated, {}, null);
    await run(s, 'read', delegated, { id: listing }, {});
    await run(s, 'write', auth(OWNER), { id: listing }, {});
    await run(s, 'ownerOnly', delegated, { id: listing }, {});
    expect(
      s.db.storeActivity.rows.map((r) => [r.ownerId, r.actorId, r.action, r.targetId]),
    ).toEqual([
      [OWNER, EMP, 'listing.updated', listing],
      [OWNER, EMP, 'listing.updated', id(60)],
      [OWNER, EMP, 'listing.updated', null],
    ]);
  });

  it('kayıt yazılamazsa yanıt bozulmaz; websocket dokunulmaz', async () => {
    const s = await setup();
    vi.spyOn(s.db.storeActivity, 'create').mockRejectedValueOnce(new Error('db down'));
    const delegated: AuthUser = { ...auth(OWNER), actorId: EMP };
    expect(await run(s, 'write', delegated, {}, { id: 'x' })).toEqual({ id: 'x' });
    const interceptor = new StoreActivityInterceptor(new Reflector(), {} as DatabaseRouter);
    const ws = { getType: () => 'ws' } as unknown as ExecutionContext;
    expect(await firstValueFrom(interceptor.intercept(ws, { handle: () => of(1) }))).toBe(1);
  });

  it('kayıt kimliği: ham UUID veya genel kimlik', () => {
    expect(targetOf(id(50).toUpperCase())).toBe(id(50));
    expect(targetOf(encodeId('BG', id(60)))).toBe(id(60));
    expect(targetOf('bozuk')).toBeNull();
    expect(targetOf(42)).toBeNull();
  });
});
