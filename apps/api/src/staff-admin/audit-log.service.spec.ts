import { describe, expect, it, vi } from 'vitest';
import { AUDIT_PAGE_SIZE, AuditLogService } from './audit-log.service.js';

const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`;
const ACTOR = id(1);
const BG_ACTOR = id(2);
const TARGET = id(3);
const NOW = new Date('2026-12-11T12:00:00Z');

function setup(rows: Record<string, unknown>[] = []) {
  const profiles = {
    TR: [{ userId: ACTOR, displayName: 'Ayşe' }],
    BG: [{ userId: BG_ACTOR, displayName: 'Мария' }],
  };
  const dbs = Object.fromEntries(
    (['TR', 'BG'] as const).map((market) => [
      market,
      {
        auditLog: { findMany: vi.fn(async () => rows) },
        profile: {
          findMany: vi.fn(async (args: { where: { userId: { in: string[] } } }) =>
            profiles[market].filter((p) => args.where.userId.in.includes(p.userId)),
          ),
        },
      },
    ]),
  ) as Record<
    'TR' | 'BG',
    {
      auditLog: { findMany: ReturnType<typeof vi.fn> };
      profile: { findMany: ReturnType<typeof vi.fn> };
    }
  >;
  const service = new AuditLogService({ db: (m: 'TR' | 'BG') => dbs[m] } as never);
  return { service, dbs };
}

const whereOf = (dbs: ReturnType<typeof setup>['dbs']) =>
  (dbs.TR.auditLog.findMany.mock.calls[0] as unknown as [{ where: Record<string, unknown> }])[0]
    .where;

describe('AuditLogService.list', () => {
  it('filtreler: tam eylem, alan öneki, kimlikler ve gün aralığı (bitiş dahil)', async () => {
    const cases: [Parameters<AuditLogService['list']>[1], Record<string, unknown>][] = [
      [{ action: 'kyc.business_approved', page: 0 }, { action: 'kyc.business_approved' }],
      [{ action: 'kyc', page: 0 }, { action: { startsWith: 'kyc.' } }],
      [{ action: 'unknown', page: 0 }, {}],
      [
        { actor: `tr_${ACTOR}`, target: TARGET.toUpperCase(), page: 0 },
        { actorId: ACTOR, targetId: TARGET },
      ],
      [
        { from: '2026-12-01', to: '2026-12-11', page: 0 },
        {
          createdAt: {
            gte: new Date('2026-12-01T00:00:00Z'),
            lt: new Date('2026-12-12T00:00:00Z'),
          },
        },
      ],
      [{ from: '01.12.2026', to: '2026-13-45', page: 0 }, {}],
      [{ to: '2026-12-11', page: 0 }, { createdAt: { lt: new Date('2026-12-12T00:00:00Z') } }],
    ];
    for (const [query, expected] of cases) {
      const { service, dbs } = setup();
      await service.list('TR', query);
      expect(whereOf(dbs)).toEqual(expected);
    }
  });

  it('geçersiz kimlik boş sonuç verir (filtre yok sayılmaz)', async () => {
    const { service, dbs } = setup();
    const result = await service.list('TR', { actor: 'nope', page: 0 });
    expect(result.items).toEqual([]);
    expect(dbs.TR.auditLog.findMany).not.toHaveBeenCalled();
    expect(result.groups).toContain('staff');
    expect(result.actions).toContain('staff.role_granted');
  });

  it('personel adı iki marketten çözülür; sayfa fazlası hasMore', async () => {
    const row = (n: number, actorId: string | null) => ({
      id: id(100 + n),
      action: 'staff.user_viewed',
      actorId,
      targetId: TARGET,
      userAgent: 'vitest',
      metadata: null,
      createdAt: NOW,
    });
    const rows = [row(0, ACTOR), row(1, BG_ACTOR), row(2, null)];
    for (let n = 3; n <= AUDIT_PAGE_SIZE; n += 1) rows.push(row(n, ACTOR));
    const { service, dbs } = setup(rows);
    const result = await service.list('TR', { page: 1 });
    expect(dbs.TR.auditLog.findMany.mock.calls[0]).toMatchObject([
      { skip: AUDIT_PAGE_SIZE, take: AUDIT_PAGE_SIZE + 1 },
    ]);
    expect(result.hasMore).toBe(true);
    expect(result.items).toHaveLength(AUDIT_PAGE_SIZE);
    expect(result.items.slice(0, 3).map((i) => i.actorName)).toEqual(['Ayşe', 'Мария', null]);
    expect(result.items[0]).toMatchObject({ createdAt: NOW.toISOString(), metadata: null });
  });

  it('kayıt yoksa ad sorgusu yapılmaz', async () => {
    const { service, dbs } = setup();
    await service.list('TR', { page: 0 });
    expect(dbs.TR.profile.findMany).not.toHaveBeenCalled();
  });
});
