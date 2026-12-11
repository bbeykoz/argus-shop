import { authFor, meta, OTHER_ID, rejection, USER_ID } from '../../test/kyc-helpers.js';
import type { AuditService } from '../audit/audit.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import type { ListingsService } from '../listings/listings.service.js';
import { STAFF_ROLE } from '../staff/staff.guard.js';
import { ListingReportsController, ReportsModerationController } from './reports.controller.js';
import { ReportsService, REPORT_QUEUE_PAGE } from './reports.service.js';

const LISTING = '0193a5b2-7c1e-7f00-8a00-000000000001';
const user = authFor('TR');
const moderator = authFor('BG');
const at = new Date('2026-12-08T10:00:00Z');

function setup() {
  const db = {
    listing: {
      findUnique: vi.fn(async (): Promise<unknown> => ({ status: 'ACTIVE', sellerId: OTHER_ID })),
      findMany: vi.fn(async () => [{ id: LISTING, sellerId: OTHER_ID, openFlags: 1 }]),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    listingReport: {
      create: vi.fn(async () => ({})),
      count: vi.fn(async () => 1),
      groupBy: vi.fn(async (args: { by: string[] }): Promise<unknown[]> =>
        args.by.length === 1
          ? [{ listingId: LISTING, _count: { _all: 3 }, _max: { createdAt: at } }]
          : [
              { listingId: LISTING, reason: 'FRAUD', _count: { _all: 2 } },
              { listingId: 'other', reason: 'FRAUD', _count: { _all: 1 } },
            ],
      ),
      findMany: vi.fn(async () => [
        {
          id: 'r1',
          reporterId: USER_ID,
          reason: 'OTHER',
          note: 'n',
          status: 'OPEN',
          handledById: null,
          handledAt: null,
          createdAt: at,
        },
      ]),
      updateMany: vi.fn(async () => ({ count: 2 })),
    },
    listingFlag: {
      findFirst: vi.fn(async (): Promise<unknown> => null),
      create: vi.fn(async () => ({})),
      count: vi.fn(async () => 1),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(db)),
  };
  const audit = { record: vi.fn(async () => undefined) };
  const listings = {
    cards: vi.fn(async (_m: unknown, _l: unknown, rows: { id: string }[]) =>
      rows.map((r) => ({ id: r.id })),
    ),
  };
  const service = new ReportsService(
    { db: () => db } as unknown as DatabaseRouter,
    listings as unknown as ListingsService,
    audit as unknown as AuditService,
  );
  return { db, audit, service };
}

describe('ReportsService.report', () => {
  it('kaydeder; eşikte bir kez işaretler', async () => {
    const { db, service } = setup();
    await service.report(user, LISTING, { reason: 'FRAUD', note: '  IBAN   istiyor ' });
    expect(db.listingReport.create).toHaveBeenCalledWith({
      data: { listingId: LISTING, reporterId: USER_ID, reason: 'FRAUD', note: 'IBAN istiyor' },
    });
    expect(db.listingFlag.create).not.toHaveBeenCalled();

    db.listingReport.count.mockResolvedValue(3);
    await service.report(user, LISTING, { reason: 'PROHIBITED' });
    expect(db.listingFlag.create).toHaveBeenCalledWith({
      data: { listingId: LISTING, source: 'REPORT', code: 'REPORTS' },
    });
    expect(db.listing.updateMany).toHaveBeenCalledWith({
      where: { id: LISTING },
      data: { openFlags: 1 },
    });
    db.listingFlag.findFirst.mockResolvedValueOnce({ id: 'flag' });
    await service.report(user, LISTING, { reason: 'PROHIBITED' });
    expect(db.listingFlag.create).toHaveBeenCalledTimes(1);
  });

  it('geçersiz istekler', async () => {
    const { db, service } = setup();
    expect((await rejection(service.report(user, 'x', { reason: 'FRAUD' }))).key).toBe(
      'listing.errors.notFound',
    );
    const other = await rejection(service.report(user, LISTING, { reason: 'OTHER', note: ' ' }));
    expect(other.key).toBe('listing.reports.errors.noteRequired');
    const long = await rejection(
      service.report(user, LISTING, { reason: 'FRAUD', note: 'a'.repeat(1001) }),
    );
    expect(long.key).toBe('common.errors.validation');
    db.listing.findUnique.mockResolvedValueOnce(null);
    expect((await rejection(service.report(user, LISTING, { reason: 'FRAUD' }))).key).toBe(
      'listing.errors.notFound',
    );
    db.listing.findUnique.mockResolvedValueOnce({ status: 'ACTIVE', sellerId: USER_ID });
    expect((await rejection(service.report(user, LISTING, { reason: 'FRAUD' }))).key).toBe(
      'listing.reports.errors.ownListing',
    );
    db.listingReport.create.mockRejectedValueOnce(Object.assign(new Error('u'), { code: 'P2002' }));
    expect((await rejection(service.report(user, LISTING, { reason: 'FRAUD' }))).key).toBe(
      'listing.reports.errors.alreadyReported',
    );
    db.listingReport.create.mockRejectedValueOnce(new Error('db down'));
    await expect(service.report(user, LISTING, { reason: 'FRAUD' })).rejects.toThrow('db down');
  });
});

describe('ReportsService moderatör', () => {
  it('kuyruk: nedenler ilana göre, sonraki sayfa', async () => {
    const { db, service } = setup();
    const queue = await service.queue('TR');
    expect(queue).toEqual({
      items: [
        {
          listing: { id: LISTING },
          sellerId: OTHER_ID,
          openFlags: 1,
          openReports: 3,
          lastReportedAt: at.toISOString(),
          reasons: { FRAUD: 2 },
        },
      ],
      nextPage: null,
    });
    db.listingReport.groupBy.mockResolvedValueOnce(
      Array.from({ length: REPORT_QUEUE_PAGE + 1 }, (_, i) => ({
        listingId: `l${i}`,
        _count: { _all: 1 },
        _max: { createdAt: null },
      })),
    );
    expect((await service.queue('TR', 2)).nextPage).toBe(3);
  });

  it('ilan şikâyetleri ve karar (denetim kaydıyla)', async () => {
    const { db, audit, service } = setup();
    expect((await service.forListing('TR', LISTING)).items[0]).toMatchObject({
      reason: 'OTHER',
      handledAt: null,
      createdAt: at.toISOString(),
    });
    expect((await rejection(service.forListing('TR', 'x'))).key).toBe('listing.errors.notFound');

    expect(await service.resolve('TR', LISTING, 'DISMISSED', moderator, meta)).toEqual({
      resolved: 2,
    });
    expect(db.listingFlag.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ resolution: 'APPROVED' }) }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      db,
      'TR',
      expect.objectContaining({
        action: 'listing.reports_resolved',
        metadata: { decision: 'DISMISSED', reports: '2', actorMarket: 'BG' },
      }),
    );
    await service.resolve('TR', LISTING, 'ACTIONED', user, meta);
    expect(db.listingFlag.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ resolution: 'REJECTED' }) }),
    );
    db.listingReport.updateMany.mockResolvedValueOnce({ count: 0 });
    expect((await rejection(service.resolve('TR', LISTING, 'ACTIONED', user, meta))).key).toBe(
      'listing.errors.notFound',
    );
    expect((await rejection(service.resolve('TR', 'x', 'ACTIONED', user, meta))).key).toBe(
      'listing.errors.notFound',
    );
  });
});

describe('şikâyet uçları', () => {
  it('servise iletir; yönetim MODERATOR ister', async () => {
    const s = {
      report: vi.fn(),
      queue: vi.fn(),
      forListing: vi.fn(),
      resolve: vi.fn(),
    };
    await new ListingReportsController(s as unknown as ReportsService).report(user, LISTING, {
      reason: 'FRAUD',
    });
    expect(s.report).toHaveBeenCalledWith(user, LISTING, { reason: 'FRAUD' });
    const c = new ReportsModerationController(s as unknown as ReportsService);
    expect(Reflect.getMetadata(STAFF_ROLE, ReportsModerationController)).toEqual(['MODERATOR']);
    await c.queue('bg', '2');
    await c.queue('tr', '-1');
    await c.queue('tr', ['x']);
    expect(s.queue.mock.calls).toEqual([
      ['BG', 2],
      ['TR', 0],
      ['TR', 0],
    ]);
    await c.forListing('tr', LISTING);
    await c.resolve('tr', LISTING, { decision: 'ACTIONED' }, user, meta);
    expect(s.resolve).toHaveBeenCalledWith('TR', LISTING, 'ACTIONED', user, meta);
  });
});
