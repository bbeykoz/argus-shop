import type { Database } from './database-router.js';
import { dbReport, formatReport, isPlannable, resetStatements, seqScansIn } from './db-report.js';

const PLAN = [
  {
    Plan: {
      'Node Type': 'Limit',
      Plans: [
        {
          'Node Type': 'Nested Loop',
          Plans: [
            { 'Node Type': 'Seq Scan', 'Relation Name': 'Listing' },
            { 'Node Type': 'Index Scan', 'Relation Name': 'ListingPhoto' },
            { 'Node Type': 'Seq Scan', 'Relation Name': 'Category' },
          ],
        },
      ],
    },
  },
];

/** SQL metnine göre yanıt veren sahte veritabanı. */
function fakeDb(options: { extension?: boolean; planFails?: boolean } = {}) {
  const executed: string[] = [];
  const query = vi.fn(async (sql: string) => {
    executed.push(sql);
    if (sql.includes('FROM pg_stat_user_tables')) {
      return [
        { table: 'Listing', liveRows: 120_000n, seqScans: 40n, indexScans: 9_000n },
        { table: 'Category', liveRows: 300n, seqScans: 900n, indexScans: 0n },
      ];
    }
    if (sql.includes('FROM pg_stat_user_indexes')) {
      return [{ index: 'Listing_publishedAt_idx', table: 'Listing', bytes: 2_097_152n }];
    }
    if (sql.startsWith('SELECT 1 FROM pg_stat_statements')) {
      if (options.extension === false) throw new Error('relation does not exist');
      return [];
    }
    if (sql.includes('FROM pg_stat_statements')) {
      return [
        {
          query: 'SELECT "id" FROM "public"."Listing" WHERE "status" = $1 LIMIT $2',
          calls: 500n,
          totalMs: 1234.5,
          meanMs: 2.469,
          rows: 10_000n,
        },
        { query: 'UPDATE "Listing" SET x = $1', calls: 3n, totalMs: 4, meanMs: 1.3, rows: 3n },
      ];
    }
    if (sql.startsWith('EXPLAIN (GENERIC_PLAN')) {
      if (options.planFails) throw new Error('could not determine data type of parameter $1\nx');
      return [{ 'QUERY PLAN': PLAN }];
    }
    return [];
  });
  const db = {
    $queryRawUnsafe: query,
    $executeRawUnsafe: vi.fn(async (sql: string) => {
      executed.push(sql);
      return 0;
    }),
  } as unknown as Database;
  return { db, executed };
}

describe('seqScansIn', () => {
  it('yalnızca büyük tablolardaki sıralı taramalar, tekrarsız', () => {
    const rows = new Map([
      ['Listing', 120_000],
      ['Category', 300],
    ]);
    expect(seqScansIn(PLAN, rows, 10_000)).toEqual([{ table: 'Listing', liveRows: 120_000 }]);
    expect(seqScansIn(PLAN, rows, 0).map((s) => s.table)).toEqual(['Listing', 'Category']);
    expect(seqScansIn(null, rows, 0)).toEqual([]);
    expect(seqScansIn([{}], rows, 0)).toEqual([]);
  });

  it('planlanabilir sorgular: SELECT ve WITH, katalog sorguları hariç', () => {
    expect(isPlannable(' select 1')).toBe(true);
    expect(isPlannable('WITH x AS (SELECT 1) SELECT * FROM x')).toBe(true);
    expect(isPlannable('UPDATE a SET b = 1')).toBe(false);
    expect(isPlannable('SELECT * FROM pg_stat_statements')).toBe(false);
  });
});

describe('dbReport', () => {
  it('en pahalı sorgular, genel planlar, tablo ve indeks kullanımı', async () => {
    const { db, executed } = fakeDb();
    const report = await dbReport(db, { top: 500, minRows: 10_000 });
    expect(report.extension).toBe(true);
    expect(report.statements[0]).toMatchObject({
      calls: 500,
      totalMs: 1234.5,
      seqScans: [{ table: 'Listing', liveRows: 120_000 }],
    });
    expect(report.statements[1]?.seqScans).toEqual([]);
    expect(report.tables[0]).toEqual({
      table: 'Listing',
      liveRows: 120_000,
      seqScans: 40,
      indexScans: 9_000,
    });
    expect(report.unusedIndexes).toEqual([
      { index: 'Listing_publishedAt_idx', table: 'Listing', bytes: 2_097_152 },
    ]);
    // Üst sınır 100, plan yalnızca okuma sorgusu için.
    expect(executed.some((sql) => sql.includes('LIMIT 100'))).toBe(true);
    expect(executed.filter((sql) => sql.startsWith('EXPLAIN'))).toHaveLength(1);

    const text = formatReport('TR', report);
    expect(text).toContain('## TR');
    expect(text).toContain('| 1 | 500 | 1234.5 | 2.5 | Listing (120000) |');
    expect(text).toContain('| Category | 300 | 900 | 0 |');
    expect(text).toContain('- Listing.Listing_publishedAt_idx (2048 KB)');
  });

  it('plan alınamazsa nedeni; eklenti yoksa yalnızca tablolar', async () => {
    const failing = fakeDb({ planFails: true });
    const report = await dbReport(failing.db, { top: 5, minRows: 0 });
    expect(report.statements[0]?.planError).toBe('could not determine data type of parameter $1');
    expect(formatReport('BG', report)).toContain('plan yok: could not determine');

    const missing = fakeDb({ extension: false });
    const bare = await dbReport(missing.db, { top: 5, minRows: 0 });
    expect(bare.extension).toBe(false);
    expect(bare.statements).toEqual([]);
    expect(formatReport('TR', bare)).toContain('`pg_stat_statements` yüklü değil');
    expect(await resetStatements(missing.db)).toBe(false);
  });

  it('sıfırlama', async () => {
    const { db, executed } = fakeDb();
    expect(await resetStatements(db)).toBe(true);
    expect(executed).toContain('SELECT pg_stat_statements_reset()::text');
    expect(executed).toContain('SELECT pg_stat_reset()::text');
  });
});
