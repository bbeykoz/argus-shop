import { recordInvite } from './invite-record.js';
import { InvitesService } from './invites.service.js';

const NOW = new Date('2027-03-27T09:00:00.000Z');
const DUE = { inviteeId: 'new', inviterId: 'old', phoneHash: 'ph', inviterActive: true };

function setup(
  over: { due?: object[]; device?: number; iban?: number; phone?: number; recent?: number } = {},
) {
  const tx = {
    invite: {
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      count: vi.fn().mockResolvedValue(over.recent ?? 0),
      update: vi.fn(),
    },
    coupon: { create: vi.fn(async ({ data }) => ({ id: `c-${data.ownerId}` })) },
  };
  const db = {
    $queryRaw: vi.fn().mockResolvedValue(over.due ?? [DUE]),
    $transaction: vi.fn(async (run: (t: typeof tx) => unknown) => run(tx)),
    session: {
      findMany: vi.fn().mockResolvedValue([{ deviceHash: 'd1' }]),
      count: vi.fn().mockResolvedValue(over.device ?? 0),
    },
    bankAccount: {
      findMany: vi.fn().mockResolvedValue([{ ibanHash: 'i1' }]),
      count: vi.fn().mockResolvedValue(over.iban ?? 0),
    },
    invite: {
      count: vi.fn().mockResolvedValue(over.phone ?? 0),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      groupBy: vi.fn().mockResolvedValue([
        { status: 'PENDING', _count: 2 },
        { status: 'REWARDED', _count: 1 },
      ]),
    },
    user: { findUniqueOrThrow: vi.fn(), updateMany: vi.fn(), findUnique: vi.fn() },
  };
  const notifications = { notifySafely: vi.fn() };
  const service = new InvitesService({ db: () => db } as never, notifications as never);
  return { service, db, tx, notifications };
}

describe('davet ödülü taraması', () => {
  it('iki tarafa kişiye özel kupon verir ve haber verir', async () => {
    const { service, tx, notifications } = setup();
    await expect(service.sweep('TR', NOW)).resolves.toEqual({
      invitesRewarded: 1,
      invitesRejected: 0,
    });
    expect(tx.invite.updateMany).toHaveBeenCalledWith({
      where: { inviteeId: 'new', status: 'PENDING' },
      data: { status: 'REWARDED', decidedAt: NOW, inviteePhoneHash: 'ph' },
    });
    expect(tx.coupon.create.mock.calls.map(([{ data }]) => data)).toEqual(
      ['new', 'old'].map((ownerId) =>
        expect.objectContaining({
          ownerId,
          code: expect.stringMatching(/^ARGUS[0-9A-Z]{8}$/),
          source: 'PLATFORM',
          amountMinor: 5_000n,
          minBasketMinor: 100_000n,
          endsAt: new Date('2027-05-26T09:00:00.000Z'),
        }),
      ),
    );
    expect(tx.invite.update).toHaveBeenCalledWith({
      where: { inviteeId: 'new' },
      data: { inviteeCouponId: 'c-new', inviterCouponId: 'c-old' },
    });
    expect(notifications.notifySafely).toHaveBeenCalledTimes(2);
    expect(notifications.notifySafely).toHaveBeenCalledWith(
      { market: 'TR', userId: 'old' },
      {
        type: 'inviteReward',
        data: { amount: { amountMinor: 5_000, currency: 'TRY' }, days: 60 },
        now: NOW,
      },
    );
  });

  it.each([
    ['aylık sınır doldu', { recent: 10 }],
    ['davet edenin hesabı kapalı', { due: [{ ...DUE, inviterActive: false }] }],
  ])('%s: yalnızca davet edilen alır', async (_, over) => {
    const { service, tx } = setup(over);
    await service.sweep('TR', NOW);
    expect(tx.coupon.create).toHaveBeenCalledOnce();
    expect(tx.invite.update).toHaveBeenCalledWith({
      where: { inviteeId: 'new' },
      data: { inviteeCouponId: 'c-new', inviterCouponId: null },
    });
  });

  it.each([
    ['SAME_DEVICE', { device: 1 }],
    ['SAME_IBAN', { iban: 1 }],
    ['SAME_PHONE', { phone: 1 }],
  ])('%s: ödül yok, neden kayıtlı', async (reason, over) => {
    const { service, db, tx } = setup(over);
    await expect(service.sweep('BG', NOW)).resolves.toEqual({
      invitesRewarded: 0,
      invitesRejected: 1,
    });
    expect(db.invite.updateMany).toHaveBeenCalledWith({
      where: { inviteeId: 'new', status: 'PENDING' },
      data: { status: 'REJECTED', reason, decidedAt: NOW },
    });
    expect(tx.coupon.create).not.toHaveBeenCalled();
  });

  it('başka tarama almışsa ödül iki kez verilmez; bir hata diğerlerini durdurmaz', async () => {
    const { service, tx, notifications } = setup({ due: [DUE, { ...DUE, inviteeId: 'x' }] });
    tx.invite.updateMany.mockResolvedValueOnce({ count: 0 });
    tx.invite.updateMany.mockRejectedValueOnce(new Error('db'));
    await expect(service.sweep('TR', NOW)).resolves.toEqual({
      invitesRewarded: 0,
      invitesRejected: 0,
    });
    expect(tx.coupon.create).not.toHaveBeenCalled();
    expect(notifications.notifySafely).not.toHaveBeenCalled();
  });
});

describe('davet sayfası', () => {
  it('kodu ilk açılışta üretir, sayıları döner', async () => {
    const { service, db } = setup({ phone: 1 });
    db.user.findUniqueOrThrow
      .mockResolvedValueOnce({ inviteCode: null })
      .mockResolvedValueOnce({ inviteCode: 'AB12CD34' });
    await expect(service.mine({ market: 'BG', userId: 'u' } as never)).resolves.toMatchObject({
      enabled: true,
      code: 'AB12CD34',
      reward: { amountMinor: 200, currency: 'EUR' },
      joined: 3,
      waiting: 2,
      rewards: 1,
    });
    expect(db.user.updateMany).toHaveBeenCalledWith({
      where: { id: 'u', inviteCode: null },
      data: { inviteCode: expect.stringMatching(/^[0-9A-Z]{8}$/) },
    });
  });

  it('bağlantı davet edenin adını gösterir; bozuk, tanınmayan ve kapalı hesapta 404', async () => {
    const { service, db } = setup();
    const inviter = { status: 'ACTIVE', profile: { displayName: 'Ece' } };
    db.user.findUnique.mockResolvedValueOnce(inviter);
    await expect(service.preview('TR', 'ab12cd34')).resolves.toMatchObject({
      code: 'AB12CD34',
      inviter: 'Ece',
      minBasket: { amountMinor: 100_000, currency: 'TRY' },
    });
    await expect(service.preview('TR', 'x')).rejects.toMatchObject({ status: 404 });
    db.user.findUnique.mockResolvedValueOnce(null);
    await expect(service.preview('TR', 'AB12CD34')).rejects.toMatchObject({ status: 404 });
    db.user.findUnique.mockResolvedValueOnce({ ...inviter, status: 'SUSPENDED' });
    await expect(service.preview('TR', 'AB12CD34')).rejects.toMatchObject({ status: 404 });
  });
});

describe('recordInvite', () => {
  it('etkin davet edeni bağlar; bozuk veya tanınmayan kodda hiçbir şey yazmaz', async () => {
    const findUnique = vi
      .fn()
      .mockResolvedValueOnce({ id: 'old', status: 'ACTIVE' })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'old', status: 'DELETED' });
    const create = vi.fn();
    const tx = { user: { findUnique }, invite: { create } } as never;
    await recordInvite(tx, 'TR', 'new', 'ab12cd34');
    expect(create).toHaveBeenCalledExactlyOnceWith({
      data: { inviteeId: 'new', inviterId: 'old' },
    });
    await recordInvite(tx, 'TR', 'new', undefined);
    await recordInvite(tx, 'TR', 'new', 'bozuk');
    expect(findUnique).toHaveBeenCalledOnce();
    await recordInvite(tx, 'TR', 'new', 'AB12CD34');
    await recordInvite(tx, 'TR', 'new', 'AB12CD34');
    expect(create).toHaveBeenCalledOnce();
  });
});
