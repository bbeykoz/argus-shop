import { encodeId } from '@argus/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import { SupportDeskService } from './support-desk.service.js';
import type { SupportFilesService } from './support-files.service.js';
import { SupportService } from './support.service.js';

const USER = '0190a000-0000-7000-8000-000000000001';
const OTHER = '0190a000-0000-7000-8000-000000000002';
const STAFF = '0190a000-0000-7000-8000-000000000003';
const STAFF2 = '0190a000-0000-7000-8000-000000000004';
const ORDER = '0190a000-0000-7000-8000-000000000005';
const LISTING = '0190a000-0000-7000-8000-000000000006';
const now = new Date('2027-02-10T10:00:00Z');
const HOUR = 3_600_000;
const META = { ip: '127.0.0.1', userAgent: 'test' };

const auth = (userId: string, market: 'TR' | 'BG' = 'TR') =>
  ({ userId, market, sessionId: 's' }) as AuthUser;

type Row = Record<string, unknown>;

/** Prisma `where` alt kümesi: eşitlik, null, `not`, `lt`, `in`. */
function matches(row: Row, where: Row = {}): boolean {
  return Object.entries(where).every(([key, cond]) => {
    const value = row[key];
    if (cond === null || typeof cond !== 'object' || cond instanceof Date) {
      return cond instanceof Date
        ? value instanceof Date && value.getTime() === cond.getTime()
        : value === cond;
    }
    const c = cond as Row;
    if ('not' in c) return value !== c.not;
    if ('lt' in c) return value instanceof Date && value < (c.lt as Date);
    if ('in' in c) return (c.in as unknown[]).includes(value);
    return true;
  });
}

function setup() {
  let seq = 0;
  const id = () => `0190a000-0000-7000-8000-1000000000${String(++seq).padStart(2, '0')}`;
  const state = {
    tickets: [] as Row[],
    messages: [] as Row[],
    admins: new Set<string>(),
    order: {
      buyerId: USER,
      sellerId: OTHER,
      id: ORDER,
      listingTitle: 'Bot',
      status: 'PAID',
    } as Row | null,
    listing: { sellerId: USER, id: LISTING, title: 'Bisiklet', status: 'ACTIVE' } as Row | null,
  };
  const ticketDb = {
    // Prisma gibi kopya döner: servis eski değerleri okuyabilsin.
    findUnique: vi.fn(async ({ where }: { where: Row }) => {
      const row = state.tickets.find((t) => t.id === where.id);
      return row ? { ...row } : null;
    }),
    findMany: vi.fn(async ({ where }: { where?: Row } = {}) =>
      state.tickets.filter((t) => matches(t, where)).map((t) => ({ ...t })),
    ),
    count: vi.fn(
      async ({ where }: { where?: Row } = {}) =>
        state.tickets.filter((t) => matches(t, where)).length,
    ),
    create: vi.fn(async ({ data }: { data: Row }) => {
      const { messages, ...rest } = data as Row & { messages: { create: Row } };
      const ticket: Row = {
        id: id(),
        number: state.tickets.length + 1,
        status: 'OPEN',
        priority: 'NORMAL',
        assigneeId: null,
        assigneeMarket: null,
        firstRespondedAt: null,
        lastStaffAt: null,
        closedAt: null,
        closedBy: null,
        rating: null,
        ratingComment: null,
        createdAt: now,
        updatedAt: now,
        ...rest,
      };
      state.tickets.push(ticket);
      const created = { ...ticket };
      const { attachments, ...message } = messages.create as Row & {
        attachments: { create: Row[] };
      };
      state.messages.push({
        id: id(),
        internal: false,
        ticketId: ticket.id,
        ...message,
        attachments: attachments.create,
      });
      return created;
    }),
    update: vi.fn(async ({ where, data }: { where: Row; data: Row }) => {
      const ticket = state.tickets.find((t) => t.id === where.id)!;
      Object.assign(ticket, data);
      return ticket;
    }),
    updateMany: vi.fn(async ({ where, data }: { where: Row; data: Row }) => {
      const rows = state.tickets.filter((t) => matches(t, where));
      for (const row of rows) Object.assign(row, data);
      return { count: rows.length };
    }),
  };
  const messageDb = {
    findMany: vi.fn(async ({ where }: { where: Row }) =>
      state.messages.filter((m) => matches(m, where)).map((m) => ({ attachments: [], ...m })),
    ),
    count: vi.fn(
      async ({ where }: { where: Row }) => state.messages.filter((m) => matches(m, where)).length,
    ),
    create: vi.fn(async ({ data }: { data: Row }) => {
      const { attachments, ...rest } = data as Row & { attachments?: { create: Row[] } };
      const message = {
        id: id(),
        internal: false,
        authorId: null,
        authorMarket: null,
        ...rest,
        attachments: attachments?.create ?? [],
      };
      state.messages.push(message);
      return message;
    }),
  };
  const db = {
    supportTicket: ticketDb,
    supportMessage: messageDb,
    order: { findUnique: vi.fn(async () => state.order) },
    listing: { findUnique: vi.fn(async () => state.listing) },
    user: {
      findUnique: vi.fn(async ({ where }: { where: Row }) => ({
        status: 'ACTIVE',
        locale: 'tr',
        createdAt: now,
        staffRoles: state.admins.has(where.id as string) ? ['ADMIN'] : ['SUPPORT'],
      })),
    },
    profile: {
      findMany: vi.fn(async ({ where }: { where: { userId: { in: string[] } } }) =>
        where.userId.in.map((userId) => ({ userId, displayName: `ad-${userId.slice(-2)}` })),
      ),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };
  const databases = { db: () => db } as unknown as DatabaseRouter;
  const files = {
    createUpload: vi.fn(() => ({ key: 'k' })),
    keys: vi.fn((_m: string, _u: string, keys: readonly string[]) => [...keys]),
    store: vi.fn(async (_m: string, _u: string, keys: readonly string[]) =>
      keys.map((key, i) => ({ key: `support/tr/${i}.webp`, contentType: 'image/webp', size: 10 })),
    ),
    guarded: vi.fn(async (_files: unknown, work: () => Promise<unknown>) => work()),
    download: vi.fn(async (file: { key: string }) => `https://s3/${file.key}`),
  };
  const notifications = { notifySafely: vi.fn(async () => undefined) };
  const audit = { record: vi.fn(async () => undefined) };
  const support = new SupportService(databases, files as unknown as SupportFilesService);
  const desk = new SupportDeskService(
    databases,
    files as unknown as SupportFilesService,
    notifications as unknown as NotificationsService,
    audit as unknown as AuditService,
  );
  return { state, db, files, notifications, audit, support, desk };
}

const input = (patch: Row = {}) => ({
  category: 'ORDER' as const,
  subject: '  Kargom   gelmedi ',
  body: 'Sipariş 5 gündür yolda.',
  uploadKeys: [] as string[],
  ...patch,
});

let t: ReturnType<typeof setup>;
beforeEach(() => {
  t = setup();
});

async function openTicket(patch: Row = {}) {
  return t.support.create(auth(USER), 'tr', input(patch) as never, now);
}

describe('SupportService', () => {
  it('talep açar: SLA kurulur, ilk ileti ve ekler kaydedilir', async () => {
    const view = await openTicket({
      orderId: encodeId('TR', ORDER),
      listingId: encodeId('TR', LISTING),
      uploadKeys: ['uploads/support/tr/x/1'],
    });
    expect(view).toMatchObject({
      reference: 'D-000001',
      subject: 'Kargom gelmedi',
      status: 'OPEN',
      category: 'ORDER',
      order: { id: encodeId('TR', ORDER), title: 'Bot' },
      listing: { id: encodeId('TR', LISTING), title: 'Bisiklet' },
      canReply: true,
      canClose: true,
      canRate: false,
    });
    expect(t.state.tickets[0]).toMatchObject({
      respondBy: new Date(now.getTime() + 24 * HOUR),
      lastUserAt: now,
      locale: 'tr',
    });
    expect(view.messages).toEqual([
      expect.objectContaining({
        author: 'USER',
        body: 'Sipariş 5 gündür yolda.',
        attachments: [{ contentType: 'image/webp', size: 10, url: 'https://s3/support/tr/0.webp' }],
      }),
    ]);
    expect(t.files.store).toHaveBeenCalledWith('TR', USER, ['uploads/support/tr/x/1']);
  });

  it('konu ve metin denetlenir', async () => {
    await expect(openTicket({ subject: 'ab' })).rejects.toMatchObject({
      details: { fields: [{ field: 'subject', code: 'too_small' }] },
    });
    await expect(openTicket({ subject: 'x'.repeat(121) })).rejects.toMatchObject({
      details: { fields: [{ field: 'subject', code: 'too_big' }] },
    });
    await expect(openTicket({ body: ' \n ' })).rejects.toMatchObject({
      details: { fields: [{ field: 'body', code: 'too_small' }] },
    });
    await expect(openTicket({ body: 'x'.repeat(5001) })).rejects.toMatchObject({
      details: { fields: [{ field: 'body', code: 'too_big' }] },
    });
  });

  it('başkasının siparişi ve ilanı bağlanamaz', async () => {
    t.state.order = { buyerId: OTHER, sellerId: STAFF };
    await expect(openTicket({ orderId: encodeId('TR', ORDER) })).rejects.toMatchObject({
      details: { fields: [{ field: 'orderId', code: 'invalid' }] },
    });
    await expect(openTicket({ orderId: encodeId('BG', ORDER) })).rejects.toMatchObject({
      details: { fields: [{ field: 'orderId', code: 'invalid' }] },
    });
    t.state.listing = { sellerId: OTHER };
    await expect(openTicket({ listingId: encodeId('TR', LISTING) })).rejects.toMatchObject({
      details: { fields: [{ field: 'listingId', code: 'invalid' }] },
    });
    await expect(openTicket({ listingId: 'bozuk' })).rejects.toMatchObject({
      details: { fields: [{ field: 'listingId', code: 'invalid' }] },
    });
    // Satıcı olarak da bağlanabilir.
    t.state.order = { buyerId: OTHER, sellerId: USER, id: ORDER, listingTitle: 'Bot' };
    await expect(openTicket({ orderId: encodeId('TR', ORDER) })).resolves.toBeTruthy();
  });

  it('açık talep sınırı aşılamaz', async () => {
    for (let i = 0; i < 5; i += 1) await openTicket();
    await expect(openTicket()).rejects.toMatchObject({
      key: 'support.errors.tooManyOpen',
      details: { values: { max: 5 } },
    });
  });

  it('talebi yalnızca sahibi görür', async () => {
    const view = await openTicket();
    await expect(t.support.detail(auth(OTHER), view.id)).rejects.toMatchObject({
      key: 'common.errors.notFound',
    });
    await expect(t.support.detail(auth(USER, 'BG'), view.id)).rejects.toMatchObject({
      key: 'common.errors.notFound',
    });
    await expect(t.support.detail(auth(USER), 'tr_bozuk')).rejects.toMatchObject({
      key: 'common.errors.notFound',
    });
  });

  it('liste açık ve kapanan taleplere ayrılır', async () => {
    const a = await openTicket();
    await openTicket();
    await t.support.close(auth(USER), a.id, now);
    const open = await t.support.list(auth(USER), 'open');
    expect(t.db.supportTicket.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { userId: USER, status: { not: 'CLOSED' } } }),
    );
    expect(open.nextPage).toBeNull();
    await t.support.list(auth(USER), 'closed', 2);
    expect(t.db.supportTicket.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { userId: USER, status: 'CLOSED' }, skip: 40 }),
    );
  });

  it('kullanıcı yanıtı talebi yeniden açar; ilk yanıtsız iletinin süresi korunur', async () => {
    const view = await openTicket();
    const ticket = t.state.tickets[0]!;
    Object.assign(ticket, { status: 'PENDING_USER', respondBy: null, lastStaffAt: now });
    const later = new Date(now.getTime() + 2 * HOUR);
    await t.support.reply(auth(USER), view.id, { body: 'Hâlâ yok', uploadKeys: [] }, later);
    expect(ticket).toMatchObject({
      status: 'OPEN',
      respondBy: new Date(later.getTime() + 24 * HOUR),
      lastUserAt: later,
    });
    const again = new Date(later.getTime() + HOUR);
    await t.support.reply(auth(USER), view.id, { body: 'Bekliyorum', uploadKeys: [] }, again);
    expect(ticket.respondBy).toEqual(new Date(later.getTime() + 24 * HOUR));
  });

  it('kapanan talebe yazılamaz; arada kapanırsa ileti eklenmez', async () => {
    const view = await openTicket();
    await t.support.close(auth(USER), view.id, now);
    await expect(
      t.support.reply(auth(USER), view.id, { body: 'Merhaba', uploadKeys: [] }),
    ).rejects.toMatchObject({ key: 'support.errors.closed' });
    await expect(t.support.close(auth(USER), view.id)).rejects.toMatchObject({
      key: 'support.errors.closed',
    });

    const other = await openTicket();
    const before = t.state.messages.length;
    t.db.supportTicket.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(
      t.support.reply(auth(USER), other.id, { body: 'Merhaba', uploadKeys: [] }),
    ).rejects.toMatchObject({ key: 'support.errors.closed' });
    expect(t.state.messages.length).toBe(before);
  });

  it('ileti sınırında yeni talep istenir', async () => {
    const view = await openTicket();
    t.db.supportMessage.count.mockResolvedValueOnce(200);
    await expect(
      t.support.reply(auth(USER), view.id, { body: 'x', uploadKeys: [] }),
    ).rejects.toMatchObject({ key: 'support.errors.tooManyMessages' });
  });

  it('kullanıcı kapatır; kapanan talep bir kez puanlanır', async () => {
    const view = await openTicket();
    await expect(t.support.rate(auth(USER), view.id, { rating: 5 })).rejects.toMatchObject({
      key: 'support.errors.notRateable',
    });
    const closed = await t.support.close(auth(USER), view.id, now);
    expect(closed).toMatchObject({
      status: 'CLOSED',
      closedBy: 'USER',
      canRate: true,
      canReply: false,
    });
    expect(closed.messages.at(-1)).toMatchObject({ author: 'SYSTEM', body: 'closedByUser' });
    await expect(
      t.support.rate(auth(USER), view.id, { rating: 4, comment: 'x'.repeat(501) }),
    ).rejects.toMatchObject({ details: { fields: [{ field: 'comment', code: 'too_big' }] } });
    const rated = await t.support.rate(auth(USER), view.id, {
      rating: 4,
      comment: ' Teşekkürler ',
    });
    expect(rated).toMatchObject({ rating: 4, ratingComment: 'Teşekkürler', canRate: false });
    await expect(t.support.rate(auth(USER), view.id, { rating: 1 })).rejects.toMatchObject({
      key: 'support.errors.notRateable',
    });
  });

  it('yükleme adresi dosya servisine devredilir', () => {
    t.support.createUpload(auth(USER), { contentType: 'application/pdf', size: 10 });
    expect(t.files.createUpload).toHaveBeenCalledWith('TR', USER, {
      contentType: 'application/pdf',
      size: 10,
    });
  });

  it('kullanıcı görevli iç notlarını görmez', async () => {
    const view = await openTicket();
    await t.desk.reply(
      'TR',
      view.id,
      auth(STAFF),
      { body: 'Not: kargo firmasına sor', internal: true },
      now,
    );
    const detail = await t.support.detail(auth(USER), view.id);
    expect(detail.messages.map((m) => m.body)).toEqual(['Sipariş 5 gündür yolda.']);
    expect(t.db.supportMessage.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { ticketId: t.state.tickets[0]!.id, internal: false } }),
    );
  });
});

describe('SupportDeskService', () => {
  it('kuyruk: görünüme göre süzer, süresi geçenleri işaretler', async () => {
    const a = await openTicket();
    await openTicket();
    const late = new Date(now.getTime() + 25 * HOUR);
    const queue = await t.desk.queue('TR', auth(STAFF), 'unassigned', undefined, 0, late);
    expect(queue.counts).toEqual({ unassigned: 2, overdue: 2, mine: 0 });
    expect(queue.items[0]).toMatchObject({
      id: a.id,
      overdue: true,
      priority: 'NORMAL',
      user: { id: encodeId('TR', USER), name: 'ad-01' },
      assignee: null,
    });
    await t.desk.queue('TR', auth(STAFF), 'mine', 'ORDER', 1, now);
    expect(t.db.supportTicket.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          status: { not: 'CLOSED' },
          assigneeMarket: 'TR',
          assigneeId: STAFF,
          category: 'ORDER',
        },
        skip: 20,
      }),
    );
    await t.desk.queue('TR', auth(STAFF), 'open', undefined, 0, now);
    expect(t.db.supportTicket.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { status: { not: 'CLOSED' } } }),
    );
    await t.desk.queue('TR', auth(STAFF), 'closed', undefined, 0, now);
    expect(t.db.supportTicket.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { status: 'CLOSED' },
        orderBy: [{ closedAt: 'desc' }, { id: 'desc' }],
      }),
    );
  });

  it('üstlenme tek görevliye; bırakma üstlenen veya yönetici', async () => {
    const view = await openTicket();
    const claimed = await t.desk.claim('TR', view.id, auth(STAFF, 'BG'), META, now);
    expect(claimed.assignee).toMatchObject({ mine: true });
    expect(claimed.actions).toEqual(['release', 'reply', 'close', 'note', 'update']);
    expect(t.audit.record).toHaveBeenCalledWith(
      expect.anything(),
      'TR',
      expect.objectContaining({
        action: 'support.ticket_claimed',
        actorId: STAFF,
        metadata: { actorMarket: 'BG' },
      }),
    );
    await expect(t.desk.claim('TR', view.id, auth(STAFF2), META)).rejects.toMatchObject({
      key: 'support.errors.alreadyClaimed',
    });
    const other = await t.desk.detail('TR', view.id, auth(STAFF2));
    expect(other.actions).toEqual(['note', 'update']);
    await expect(t.desk.release('TR', view.id, auth(STAFF2), META)).rejects.toMatchObject({
      key: 'support.errors.notClaimed',
    });
    t.state.admins.add(STAFF2);
    const released = await t.desk.release('TR', view.id, auth(STAFF2), META);
    expect(released.assignee).toBeNull();
    await expect(t.desk.release('TR', view.id, auth(STAFF), META)).rejects.toMatchObject({
      key: 'support.errors.notClaimed',
    });
  });

  it('yarışta bırakma kaybederse çakışma', async () => {
    const view = await openTicket();
    await t.desk.claim('TR', view.id, auth(STAFF), META, now);
    t.db.supportTicket.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(t.desk.release('TR', view.id, auth(STAFF), META)).rejects.toMatchObject({
      key: 'payment.errors.conflict',
    });
  });

  it('başka marketin kimliği ve bilinmeyen talep yoktur', async () => {
    const view = await openTicket();
    await expect(t.desk.detail('BG', view.id, auth(STAFF))).rejects.toMatchObject({
      key: 'common.errors.notFound',
    });
    await expect(t.desk.detail('TR', encodeId('TR', OTHER), auth(STAFF))).rejects.toMatchObject({
      key: 'common.errors.notFound',
    });
  });

  it('yanıt: sahipsiz talep üstlenilir, kullanıcı beklenir ve bildirim gider', async () => {
    const view = await openTicket();
    const later = new Date(now.getTime() + 3 * HOUR);
    const detail = await t.desk.reply(
      'TR',
      view.id,
      auth(STAFF),
      { body: 'Kargo firmasıyla görüştük.', internal: false },
      later,
    );
    expect(t.state.tickets[0]).toMatchObject({
      status: 'PENDING_USER',
      respondBy: null,
      firstRespondedAt: later,
      lastStaffAt: later,
      assigneeId: STAFF,
      assigneeMarket: 'TR',
    });
    expect(detail.autoCloseAt).toBe(new Date(later.getTime() + 7 * 24 * HOUR).toISOString());
    expect(detail.messages.at(-1)).toMatchObject({
      author: 'STAFF',
      staff: { name: 'ad-03', mine: true },
    });
    expect(t.audit.record).toHaveBeenCalledWith(
      expect.anything(),
      'TR',
      expect.objectContaining({ action: 'support.ticket_claimed', metadata: { viaReply: true } }),
    );
    expect(t.notifications.notifySafely).toHaveBeenCalledWith(
      { market: 'TR', userId: USER },
      { type: 'supportReplied', data: { ticketId: view.id, number: 'D-000001' } },
    );
    // İkinci yanıtta ilk yanıt zamanı korunur, yeniden üstlenme yazılmaz.
    t.audit.record.mockClear();
    await t.desk.reply('TR', view.id, auth(STAFF), { body: 'Ek bilgi', internal: false }, now);
    expect(t.state.tickets[0]!.firstRespondedAt).toEqual(later);
    expect(t.audit.record).not.toHaveBeenCalled();
  });

  it('iç not durumu değiştirmez ve bildirim göndermez', async () => {
    const view = await openTicket();
    await t.desk.reply('TR', view.id, auth(STAFF2), { body: 'İç not', internal: true }, now);
    expect(t.state.tickets[0]).toMatchObject({ status: 'OPEN', assigneeId: null });
    expect(t.state.messages.at(-1)).toMatchObject({ internal: true, author: 'STAFF' });
    expect(t.notifications.notifySafely).not.toHaveBeenCalled();
  });

  it('başkasının talebine yalnızca yönetici yanıt verir; kapanan talebe yazılmaz', async () => {
    const view = await openTicket();
    await t.desk.claim('TR', view.id, auth(STAFF), META, now);
    await expect(
      t.desk.reply('TR', view.id, auth(STAFF2), { body: 'Merhaba', internal: false }),
    ).rejects.toMatchObject({ key: 'support.errors.assignedToOther' });
    // İç not herkese açık.
    await t.desk.reply('TR', view.id, auth(STAFF2), { body: 'Not', internal: true });
    t.state.admins.add(STAFF2);
    await t.desk.reply('TR', view.id, auth(STAFF2), { body: 'Merhaba', internal: false });
    expect(t.state.tickets[0]).toMatchObject({ assigneeId: STAFF, status: 'PENDING_USER' });

    t.db.supportMessage.count.mockResolvedValueOnce(200);
    await expect(
      t.desk.reply('TR', view.id, auth(STAFF), { body: 'x', internal: false }),
    ).rejects.toMatchObject({ key: 'support.errors.tooManyMessages' });

    await t.desk.close('TR', view.id, auth(STAFF), undefined, META, now);
    await expect(
      t.desk.reply('TR', view.id, auth(STAFF), { body: 'x', internal: false }),
    ).rejects.toMatchObject({ key: 'support.errors.closed' });
    await expect(t.desk.claim('TR', view.id, auth(STAFF2), META)).rejects.toMatchObject({
      key: 'support.errors.closed',
    });
  });

  it('yanıt sırasında talep kapanırsa ileti eklenmez', async () => {
    const view = await openTicket();
    t.db.supportTicket.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(
      t.desk.reply('TR', view.id, auth(STAFF), { body: 'Merhaba', internal: false }),
    ).rejects.toMatchObject({ key: 'support.errors.closed' });
    expect(t.notifications.notifySafely).not.toHaveBeenCalled();
  });

  it('öncelik ve konu güncellenir, denetim kaydına eski değerlerle yazılır', async () => {
    const view = await openTicket();
    const updated = await t.desk.update(
      'TR',
      view.id,
      auth(STAFF),
      { priority: 'URGENT', category: 'PAYMENT' },
      META,
    );
    expect(updated).toMatchObject({ priority: 'URGENT', category: 'PAYMENT' });
    expect(t.audit.record).toHaveBeenCalledWith(
      expect.anything(),
      'TR',
      expect.objectContaining({
        action: 'support.ticket_updated',
        metadata: {
          priority: 'URGENT',
          fromPriority: 'NORMAL',
          category: 'PAYMENT',
          fromCategory: 'ORDER',
        },
      }),
    );
    await t.desk.update('TR', view.id, auth(STAFF), { priority: 'LOW' }, META);
    expect(t.state.tickets[0]).toMatchObject({ priority: 'LOW', category: 'PAYMENT' });
    await t.desk.close('TR', view.id, auth(STAFF), '  ', META, now);
    await expect(
      t.desk.update('TR', view.id, auth(STAFF), { priority: 'HIGH' }, META),
    ).rejects.toMatchObject({ key: 'support.errors.closed' });
  });

  it('görevli son yanıtla kapatır; kullanıcıya bildirim gider', async () => {
    const view = await openTicket();
    const closed = await t.desk.close('TR', view.id, auth(STAFF), 'Sorun çözüldü.', META, now);
    expect(closed).toMatchObject({ status: 'CLOSED', closedBy: 'STAFF', actions: [] });
    expect(closed.messages.slice(-2)).toEqual([
      expect.objectContaining({ author: 'STAFF', body: 'Sorun çözüldü.' }),
      expect.objectContaining({ author: 'SYSTEM', body: 'closedByStaff' }),
    ]);
    expect(t.notifications.notifySafely).toHaveBeenCalledWith(
      { market: 'TR', userId: USER },
      {
        type: 'supportClosed',
        data: { ticketId: view.id, number: 'D-000001', by: 'STAFF' },
      },
    );
    await expect(t.desk.close('TR', view.id, auth(STAFF), undefined, META)).rejects.toMatchObject({
      key: 'support.errors.closed',
    });
  });

  it('kapatma yarışı kaybedilirse çakışma; başkasının talebini kapatamaz', async () => {
    const view = await openTicket();
    t.db.supportTicket.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(t.desk.close('TR', view.id, auth(STAFF), undefined, META)).rejects.toMatchObject({
      key: 'support.errors.closed',
    });
    await t.desk.claim('TR', view.id, auth(STAFF), META, now);
    await expect(t.desk.close('TR', view.id, auth(STAFF2), undefined, META)).rejects.toMatchObject({
      key: 'support.errors.assignedToOther',
    });
  });

  it('otomatik kapanma: süresi dolan ve kullanıcının yazmadığı talepler', async () => {
    await openTicket();
    await openTicket();
    await openTicket();
    const [due, fresh, open] = t.state.tickets as [Row, Row, Row];
    Object.assign(due, {
      status: 'PENDING_USER',
      lastStaffAt: new Date(now.getTime() - 8 * 24 * HOUR),
    });
    Object.assign(fresh, {
      status: 'PENDING_USER',
      lastStaffAt: new Date(now.getTime() - 2 * 24 * HOUR),
    });
    Object.assign(open, { lastStaffAt: new Date(now.getTime() - 9 * 24 * HOUR) });
    expect(await t.desk.autoClose('TR', now)).toBe(1);
    expect(due).toMatchObject({ status: 'CLOSED', closedBy: 'AUTO', closedAt: now });
    expect(fresh.status).toBe('PENDING_USER');
    expect(open.status).toBe('OPEN');
    expect(t.state.messages.at(-1)).toMatchObject({ author: 'SYSTEM', body: 'closedAuto' });
    expect(t.notifications.notifySafely).toHaveBeenCalledWith(
      { market: 'TR', userId: USER },
      {
        type: 'supportClosed',
        data: {
          ticketId: encodeId('TR', due.id as string),
          number: 'D-000001',
          by: 'AUTO',
          days: 7,
        },
      },
    );
    // Tekrar çalıştırılabilir; arada yazan kullanıcı kazanır.
    expect(await t.desk.autoClose('TR', now)).toBe(0);
    Object.assign(fresh, { lastStaffAt: new Date(now.getTime() - 8 * 24 * HOUR) });
    t.db.supportTicket.updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await t.desk.autoClose('TR', now)).toBe(0);
  });

  it('ayrıntı: kullanıcı, bağlı sipariş ve ilan, iç notlar dahil iletiler', async () => {
    const view = await openTicket({
      orderId: encodeId('TR', ORDER),
      listingId: encodeId('TR', LISTING),
    });
    await t.desk.reply('TR', view.id, auth(STAFF), { body: 'İç', internal: true }, now);
    const detail = await t.desk.detail(
      'TR',
      view.id,
      auth(STAFF2),
      new Date(now.getTime() + 30 * HOUR),
    );
    expect(detail).toMatchObject({
      overdue: true,
      user: { id: encodeId('TR', USER), name: 'ad-01', status: 'ACTIVE', locale: 'tr' },
      order: { id: encodeId('TR', ORDER), title: 'Bot', status: 'PAID' },
      listing: { id: encodeId('TR', LISTING), title: 'Bisiklet', status: 'ACTIVE' },
      actions: ['claim', 'reply', 'close', 'note', 'update'],
    });
    expect(detail.messages.map((m) => [m.author, m.internal])).toEqual([
      ['USER', false],
      ['STAFF', true],
    ]);
    expect(detail.messages[1]).toMatchObject({ staff: { name: 'ad-03', mine: false } });
  });
});
