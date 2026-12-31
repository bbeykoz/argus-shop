import { encodeId } from '@argus/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../auth/auth.types.js';
import {
  BUY_REQUEST_QUEUE_PAGE,
  BuyRequestModerationService,
} from './buy-request-moderation.service.js';
import {
  BuyRequestModerationController,
  BuyRequestsController,
  MyBuyRequestsController,
} from './buy-requests.controller.js';

const BUYER = '0190a000-0000-7000-8000-000000000001';
const READER = '0190a000-0000-7000-8000-000000000002';
const REQUEST = '0190a000-0000-7000-8000-000000000003';
const now = new Date('2027-04-06T10:00:00Z');
const publicId = encodeId('TR', REQUEST);
const META = { ip: '127.0.0.1', userAgent: 'test' } as never;
const auth = (userId: string, market: 'TR' | 'BG' = 'TR'): AuthUser =>
  ({ userId, market, publicId: encodeId(market, userId), sessionId: 's' }) as AuthUser;

const row = (patch: Record<string, unknown> = {}) => ({
  id: REQUEST,
  buyerId: BUYER,
  title: 'iPhone 13',
  description: 'Kutulu olsun.',
  locale: 'tr',
  status: 'ACTIVE',
  createdAt: now,
  buyer: { profile: { displayName: 'Ayşe Yılmaz' } as { displayName: string } | null },
  reports: [{ reason: 'OFFENSIVE', note: null, createdAt: now }],
  ...patch,
});

function setup() {
  const state = {
    request: row() as Record<string, unknown> | null,
    page: [row()] as unknown[],
    openReports: 1,
    reopened: 0,
    changed: 1,
  };
  const db = {
    buyRequest: {
      findUnique: vi.fn(async () => state.request),
      findMany: vi.fn(async () => state.page),
      updateMany: vi.fn(async (_args?: unknown) => ({ count: state.changed })),
    },
    buyRequestReport: {
      count: vi.fn(async () => state.openReports),
      create: vi.fn(async (_args?: unknown): Promise<unknown> => ({})),
      updateMany: vi.fn(async (_args?: unknown) => ({ count: state.reopened })),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };
  const notifications = { notifySafely: vi.fn(async (..._args: unknown[]) => undefined) };
  const audit = { record: vi.fn(async (..._args: unknown[]) => undefined) };
  const service = new BuyRequestModerationService(
    { db: () => db } as never,
    notifications as never,
    audit as never,
  );
  return { service, state, db, notifications, audit };
}

let t: ReturnType<typeof setup>;
beforeEach(() => {
  t = setup();
});

describe('Alım ilanı şikâyeti', () => {
  const report = (input: { reason: 'OFFENSIVE' | 'OTHER'; note?: string }, user = auth(READER)) =>
    t.service.report(user, publicId, input, now);

  it('yazılır; karara bağlanmış olan yeniden açılır', async () => {
    await report({ reason: 'OFFENSIVE' });
    expect(t.db.buyRequestReport.create).toHaveBeenCalledTimes(1);
    t.state.reopened = 1;
    await report({ reason: 'OTHER', note: 'Yanıltıcı' });
    expect(t.db.buyRequestReport.create).toHaveBeenCalledTimes(1);
  });

  it('kendi ilanı, açıklamasız "diğer", uzun not ve gizlenen reddedilir', async () => {
    await expect(report({ reason: 'OFFENSIVE' }, auth(BUYER))).rejects.toMatchObject({
      key: 'buyRequest.errors.ownRequest',
    });
    await expect(report({ reason: 'OTHER' })).rejects.toMatchObject({
      key: 'buyRequest.errors.reportNoteRequired',
    });
    await expect(report({ reason: 'OFFENSIVE', note: 'a'.repeat(5000) })).rejects.toMatchObject({
      key: 'common.errors.validation',
    });
    t.state.request = row({ status: 'HIDDEN' });
    await expect(report({ reason: 'OFFENSIVE' })).rejects.toMatchObject({ status: 404 });
  });

  it('ikinci açık şikâyet 409; başka hata olduğu gibi çıkar', async () => {
    t.db.buyRequestReport.create.mockRejectedValueOnce({ code: 'P2002' });
    await expect(report({ reason: 'OFFENSIVE' })).rejects.toMatchObject({ status: 409 });
    t.db.buyRequestReport.create.mockRejectedValueOnce(new Error('db down'));
    await expect(report({ reason: 'OFFENSIVE' })).rejects.toThrow('db down');
  });
});

describe('Moderasyon', () => {
  const decide = (decision: 'PUBLISH' | 'HIDE', note?: string, actor = auth(READER)) =>
    t.service.decide('TR', publicId, decision, note, actor, META, now);

  it('kuyruk açık şikâyetlerle döner', async () => {
    const queue = await t.service.queue('TR');
    expect(queue).toMatchObject({
      nextPage: null,
      items: [
        {
          id: publicId,
          buyer: { id: encodeId('TR', BUYER), name: 'Ayşe Yılmaz' },
          reports: [{ reason: 'OFFENSIVE', note: null, createdAt: now.toISOString() }],
        },
      ],
    });
    t.state.page = Array.from({ length: BUY_REQUEST_QUEUE_PAGE + 1 }, () =>
      row({ buyer: { profile: null } }),
    );
    const full = await t.service.queue('TR', 1);
    expect(full.nextPage).toBe(2);
    expect(full.items[0]!.buyer.name).toBeNull();
  });

  it('yayında kalır: şikâyet reddedilir, bildirim gitmez', async () => {
    await expect(decide('PUBLISH')).resolves.toEqual({ status: 'ACTIVE' });
    expect(t.db.buyRequestReport.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'DISMISSED' }) }),
    );
    expect(t.notifications.notifySafely).not.toHaveBeenCalled();
  });

  it('gizlenir: gerekçe sahibine gider, karar kayda yazılır', async () => {
    await expect(decide('HIDE', 'Yasaklı ürün aranıyor', auth(READER, 'BG'))).resolves.toEqual({
      status: 'HIDDEN',
    });
    expect(t.notifications.notifySafely).toHaveBeenCalledWith(
      { market: 'TR', userId: BUYER },
      expect.objectContaining({
        type: 'buyRequestHidden',
        data: { requestId: publicId, requestTitle: 'iPhone 13', note: 'Yasaklı ürün aranıyor' },
      }),
    );
    expect(t.audit.record).toHaveBeenCalledWith(
      t.db,
      'TR',
      expect.objectContaining({
        action: 'buyRequest.moderated',
        metadata: expect.objectContaining({ decision: 'HIDE', actorMarket: 'BG' }),
      }),
    );
  });

  it('gerekçesiz gizleme, şikâyetsiz yayın ve araya giren karar reddedilir', async () => {
    await expect(decide('HIDE')).rejects.toMatchObject({ key: 'common.errors.validation' });
    await expect(decide('HIDE', '   ')).rejects.toMatchObject({ key: 'common.errors.validation' });
    t.state.changed = 0;
    await expect(decide('PUBLISH')).rejects.toMatchObject({ status: 409 });
    t.state.openReports = 0;
    await expect(decide('PUBLISH')).rejects.toMatchObject({ status: 409 });
    t.state.request = row({ status: 'HIDDEN' });
    await expect(decide('HIDE', 'Yasaklı ürün aranıyor')).rejects.toMatchObject({ status: 409 });
    t.state.request = null;
    await expect(decide('PUBLISH')).rejects.toMatchObject({ status: 404 });
    await expect(
      t.service.decide('TR', 'bozuk', 'PUBLISH', undefined, auth(READER), META, now),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe('Uç noktalar', () => {
  const requests = {
    list: vi.fn(),
    one: vi.fn(),
    create: vi.fn(),
    close: vi.fn(),
    offer: vi.fn(),
    withdraw: vi.fn(),
    mine: vi.fn(),
    viewer: vi.fn(),
  };
  const moderation = { report: vi.fn(), queue: vi.fn(), decide: vi.fn() };
  const ctx = { market: 'TR', locale: 'tr' } as never;
  const user = auth(READER);

  it('bozuk sayfa sıfır, uzun kategori yok sayılır', () => {
    const open = new BuyRequestsController(requests as never, moderation as never);
    open.list(ctx, 'c1', '2');
    open.list(ctx, 'a'.repeat(65), '-1');
    open.list(ctx, ['x'], ['1']);
    expect(requests.list.mock.calls).toEqual([
      ['TR', 'tr', 'c1', 2],
      ['TR', 'tr', undefined, 0],
      ['TR', 'tr', undefined, 0],
    ]);
  });

  it('kullanıcı ve isteğin dili servise geçer', async () => {
    const open = new BuyRequestsController(requests as never, moderation as never);
    open.one(ctx, publicId);
    expect(requests.one).toHaveBeenCalledWith('TR', 'tr', publicId);
    open.create(user, ctx, { categoryId: 'c', title: 'x' });
    expect(requests.create).toHaveBeenCalledWith(user, 'tr', { categoryId: 'c', title: 'x' });
    await open.close(user, publicId);
    expect(requests.close).toHaveBeenCalledWith(user, publicId);
    await open.offer(user, publicId, 'l');
    expect(requests.offer).toHaveBeenCalledWith(user, publicId, 'l');
    await open.withdraw(user, publicId, 'l');
    expect(requests.withdraw).toHaveBeenCalledWith(user, publicId, 'l');
    await open.report(user, publicId, { reason: 'OFFENSIVE' });
    expect(moderation.report).toHaveBeenCalledWith(user, publicId, { reason: 'OFFENSIVE' });
    const own = new MyBuyRequestsController(requests as never);
    own.mine(user, ctx);
    expect(requests.mine).toHaveBeenCalledWith(user, 'tr');
    own.view(user, ctx, publicId);
    expect(requests.viewer).toHaveBeenCalledWith(user, 'tr', publicId);
    const admin = new BuyRequestModerationController(moderation as never);
    admin.queue('bg', '3');
    expect(moderation.queue).toHaveBeenCalledWith('BG', 3);
    admin.decide('bg', publicId, { decision: 'PUBLISH' }, user, META);
    expect(moderation.decide).toHaveBeenCalledWith(
      'BG',
      publicId,
      'PUBLISH',
      undefined,
      user,
      META,
    );
  });
});
