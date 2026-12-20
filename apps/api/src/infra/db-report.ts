import type { Database } from './database-router.js';

/**
 * Sorgu analizi raporu (Faz 9g, ADR-0077). Yük testinden sonra çalıştırılır:
 * `pg_stat_statements` en çok süre harcayan sorguları, genel planlarını (`EXPLAIN (GENERIC_PLAN)`,
 * PostgreSQL 16+) ve büyük tablodaki sıralı taramaları raporlar; tablo ve indeks kullanımını
 * ekler. Sorgu metni parametresizdir (`$1`); değerler, dolayısıyla kişisel veri, rapora girmez.
 */

export interface StatementRow {
  readonly query: string;
  readonly calls: number;
  readonly totalMs: number;
  readonly meanMs: number;
  readonly rows: number;
}

export interface TableRow {
  readonly table: string;
  readonly liveRows: number;
  readonly seqScans: number;
  readonly indexScans: number;
}

export interface UnusedIndexRow {
  readonly index: string;
  readonly table: string;
  readonly bytes: number;
}

export interface SeqScan {
  readonly table: string;
  readonly liveRows: number;
}

export interface AnalyzedStatement extends StatementRow {
  /** Büyük tablolardaki sıralı taramalar (indeks adayı). */
  readonly seqScans: readonly SeqScan[];
  /** Plan alınamadıysa nedeni (ör. yardımcı komut). */
  readonly planError?: string;
}

export interface DbReport {
  readonly extension: boolean;
  readonly statements: readonly AnalyzedStatement[];
  readonly tables: readonly TableRow[];
  readonly unusedIndexes: readonly UnusedIndexRow[];
}

interface PlanNode {
  readonly 'Node Type'?: string;
  readonly 'Relation Name'?: string;
  readonly Plans?: readonly PlanNode[];
}

/** Plan ağacındaki, en az `minRows` satırlı tablolara yapılan sıralı taramalar. */
export function seqScansIn(
  plan: unknown,
  liveRows: ReadonlyMap<string, number>,
  minRows: number,
): SeqScan[] {
  const found = new Map<string, SeqScan>();
  const visit = (node: PlanNode | undefined) => {
    if (!node) return;
    const table = node['Relation Name'];
    if (node['Node Type'] === 'Seq Scan' && table) {
      const rows = liveRows.get(table) ?? 0;
      if (rows >= minRows) found.set(table, { table, liveRows: rows });
    }
    for (const child of node.Plans ?? []) visit(child);
  };
  const root = Array.isArray(plan) ? (plan[0] as { Plan?: PlanNode } | undefined)?.Plan : undefined;
  visit(root);
  return [...found.values()];
}

/** Yalnızca okuma sorguları planlanır (yazma ve yardımcı komutlar atlanır). */
export function isPlannable(query: string): boolean {
  return (
    /^\s*(select|with)\b/i.test(query) && !/pg_stat_|pg_catalog|information_schema/i.test(query)
  );
}

const num = (value: unknown) => Number(value ?? 0);

export async function ensureStatements(db: Database): Promise<boolean> {
  try {
    await db.$executeRawUnsafe('CREATE EXTENSION IF NOT EXISTS pg_stat_statements');
    await db.$queryRawUnsafe('SELECT 1 FROM pg_stat_statements LIMIT 1');
    return true;
  } catch {
    // Kütüphane `shared_preload_libraries` ile yüklenmemiş ya da yetki yok.
    return false;
  }
}

/** Yük testinden önce sayaçları sıfırlar. */
export async function resetStatements(db: Database): Promise<boolean> {
  if (!(await ensureStatements(db))) return false;
  // İki işlev de void döner: Prisma void sütunu çözemez, metne çevrilir.
  await db.$queryRawUnsafe('SELECT pg_stat_statements_reset()::text');
  await db.$queryRawUnsafe('SELECT pg_stat_reset()::text');
  return true;
}

export async function dbReport(
  db: Database,
  options: { readonly top: number; readonly minRows: number },
): Promise<DbReport> {
  const tables = (
    await db.$queryRawUnsafe<Record<string, unknown>[]>(
      // Satır sayısı planlayıcı tahmininden: `pg_stat_reset()` sonrası `n_live_tup` sıfırlanır.
      `SELECT s.relname AS "table", GREATEST(c.reltuples, 0)::bigint AS "liveRows",
              s.seq_scan AS "seqScans", COALESCE(s.idx_scan, 0) AS "indexScans"
         FROM pg_stat_user_tables s JOIN pg_class c ON c.oid = s.relid
        ORDER BY s.seq_tup_read DESC, c.reltuples DESC`,
    )
  ).map((r) => ({
    table: String(r.table),
    liveRows: num(r.liveRows),
    seqScans: num(r.seqScans),
    indexScans: num(r.indexScans),
  }));
  const liveRows = new Map(tables.map((t) => [t.table, t.liveRows]));
  const busiest = tables.slice(0, 30);
  const unusedIndexes = (
    await db.$queryRawUnsafe<Record<string, unknown>[]>(
      `SELECT s.indexrelname AS "index", s.relname AS "table",
              pg_relation_size(s.indexrelid) AS "bytes"
         FROM pg_stat_user_indexes s JOIN pg_index i ON i.indexrelid = s.indexrelid
        WHERE s.idx_scan = 0 AND NOT i.indisunique AND NOT i.indisprimary
        ORDER BY pg_relation_size(s.indexrelid) DESC LIMIT 30`,
    )
  ).map((r) => ({ index: String(r.index), table: String(r.table), bytes: num(r.bytes) }));

  const extension = await ensureStatements(db);
  const statements: AnalyzedStatement[] = [];
  if (extension) {
    const rows = await db.$queryRawUnsafe<Record<string, unknown>[]>(
      `SELECT query, calls, total_exec_time AS "totalMs", mean_exec_time AS "meanMs", rows
         FROM pg_stat_statements
        WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
          AND query !~* '(pg_stat_|pg_catalog|information_schema|^\\s*EXPLAIN)'
        ORDER BY total_exec_time DESC LIMIT ${Math.max(1, Math.min(100, options.top))}`,
    );
    for (const row of rows) {
      const statement: StatementRow = {
        query: String(row.query),
        calls: num(row.calls),
        totalMs: num(row.totalMs),
        meanMs: num(row.meanMs),
        rows: num(row.rows),
      };
      if (!isPlannable(statement.query)) {
        statements.push({ ...statement, seqScans: [] });
        continue;
      }
      try {
        const [result] = await db.$queryRawUnsafe<{ 'QUERY PLAN': unknown }[]>(
          `EXPLAIN (GENERIC_PLAN, FORMAT JSON) ${statement.query}`,
        );
        statements.push({
          ...statement,
          seqScans: seqScansIn(result?.['QUERY PLAN'], liveRows, options.minRows),
        });
      } catch (error) {
        statements.push({
          ...statement,
          seqScans: [],
          planError: error instanceof Error ? error.message.split('\n')[0] : 'plan alınamadı',
        });
      }
    }
  }
  return { extension, statements, tables: busiest, unusedIndexes };
}

const ms = (value: number) => value.toFixed(1);
const oneLine = (query: string, max = 160) => {
  const flat = query.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

/** Raporu Markdown olarak yazar (ILERLEME ve ADR'ye eklenebilir). */
export function formatReport(market: string, report: DbReport): string {
  const lines = [`## ${market}`, ''];
  if (!report.extension) {
    lines.push(
      '`pg_stat_statements` yüklü değil (`shared_preload_libraries`); yalnızca tablo istatistikleri.',
      '',
    );
  } else {
    lines.push(
      '| # | Çağrı | Toplam ms | Ort. ms | Sıralı tarama | Sorgu |',
      '| - | ----- | --------- | ------- | ------------- | ----- |',
    );
    report.statements.forEach((s, i) => {
      const scans = s.planError
        ? `plan yok: ${s.planError}`
        : s.seqScans.map((x) => `${x.table} (${x.liveRows})`).join(', ') || '-';
      lines.push(
        `| ${i + 1} | ${s.calls} | ${ms(s.totalMs)} | ${ms(s.meanMs)} | ${scans} | \`${oneLine(s.query).replace(/\|/g, '\\|')}\` |`,
      );
    });
    lines.push('');
  }
  lines.push(
    '| Tablo | Satır | Sıralı tarama | İndeks taraması |',
    '| ----- | ----- | ------------- | --------------- |',
  );
  for (const t of report.tables) {
    lines.push(`| ${t.table} | ${t.liveRows} | ${t.seqScans} | ${t.indexScans} |`);
  }
  lines.push('');
  if (report.unusedIndexes.length > 0) {
    lines.push('Kullanılmayan indeksler (bu ölçüm süresince):', '');
    for (const u of report.unusedIndexes) {
      lines.push(`- ${u.table}.${u.index} (${Math.round(u.bytes / 1024)} KB)`);
    }
    lines.push('');
  }
  return lines.join('\n');
}
