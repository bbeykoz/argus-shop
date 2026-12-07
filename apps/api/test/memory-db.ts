import { randomUUID } from 'node:crypto';

/**
 * Birim testleri için bellek içi Prisma benzeri veritabanı (katalog ve personel tabloları).
 * Yalnızca servislerin kullandığı alt küme: eşitlik, `in`, `startsWith`, `OR`, bileşik tekil
 * anahtarlar, sıralama, `select`, transaction geri alma. Üretim kodunda kullanılmaz.
 */
type Row = Record<string, unknown>;
type Where = Record<string, unknown>;

interface TableSpec {
  readonly uniques: readonly (readonly string[])[];
  readonly defaults: () => Row;
}

const now = () => new Date();
const SPECS: Record<string, TableSpec> = {
  category: {
    uniques: [['id'], ['key']],
    defaults: () => ({ icon: null, sortOrder: 0, enabled: true, archivedAt: null, parentId: null }),
  },
  categorySlug: {
    uniques: [
      ['categoryId', 'locale'],
      ['locale', 'slug'],
    ],
    defaults: () => ({}),
  },
  attributeDefinition: {
    uniques: [['id'], ['categoryId', 'key']],
    defaults: () => ({
      required: false,
      filterable: false,
      dependsOn: null,
      minValue: null,
      maxValue: null,
      maxLength: null,
      sortOrder: 0,
      archivedAt: null,
      createdAt: now(),
      updatedAt: now(),
    }),
  },
  attributeOption: {
    uniques: [['id'], ['attributeId', 'value']],
    defaults: () => ({ parentOptionId: null, sortOrder: 0, archivedAt: null }),
  },
  translation: {
    uniques: [['id'], ['entity', 'entityId', 'locale', 'field']],
    defaults: () => ({ id: randomUUID() }),
  },
  auditLog: { uniques: [['id']], defaults: () => ({ id: randomUUID(), createdAt: now() }) },
  user: {
    uniques: [['id'], ['emailHash']],
    defaults: () => ({ status: 'ACTIVE', staffRoles: [], staffMarkets: [], totpEnabledAt: null }),
  },
  session: { uniques: [['id']], defaults: () => ({ secondFactorAt: null }) },
};

const OPERATORS = new Set(['in', 'notIn', 'startsWith', 'not', 'equals']);
const isPlain = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Date);
const same = (a: unknown, b: unknown) =>
  a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b;

function matches(row: Row, where: Where | undefined): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, condition]) => {
    if (key === 'OR') return (condition as Where[]).some((w) => matches(row, w));
    if (key === 'AND') return (condition as Where[]).every((w) => matches(row, w));
    if (condition === undefined) return true;
    if (condition === null) return row[key] === null || row[key] === undefined;
    if (isPlain(condition)) {
      const keys = Object.keys(condition);
      if (keys.length > 0 && keys.every((k) => OPERATORS.has(k))) {
        const value = row[key];
        return keys.every((op) => {
          const arg = condition[op];
          if (op === 'in') return (arg as unknown[]).some((a) => same(a, value));
          if (op === 'notIn') return !(arg as unknown[]).some((a) => same(a, value));
          if (op === 'startsWith')
            return typeof value === 'string' && value.startsWith(arg as string);
          if (op === 'not')
            return arg === null ? value !== null && value !== undefined : !same(value, arg);
          return same(value, arg);
        });
      }
      // Bileşik tekil anahtar: { categoryId_locale: { categoryId, locale } }
      return matches(row, condition);
    }
    return same(row[key], condition);
  });
}

function sortRows(rows: Row[], orderBy: unknown): Row[] {
  if (!orderBy) return rows;
  const orders = (Array.isArray(orderBy) ? orderBy : [orderBy]) as Record<string, string>[];
  return [...rows].sort((a, b) => {
    for (const order of orders) {
      for (const [field, direction] of Object.entries(order)) {
        const x = a[field] as number | string;
        const y = b[field] as number | string;
        if (x === y) continue;
        const cmp = x < y ? -1 : 1;
        return direction === 'desc' ? -cmp : cmp;
      }
    }
    return 0;
  });
}

const clone = <T>(value: T): T => structuredClone(value);

function project(row: Row, select: Record<string, unknown> | undefined): Row {
  if (!select) return clone(row);
  return Object.fromEntries(
    Object.entries(select)
      .filter(([, on]) => on === true)
      .map(([key]) => [key, clone(row[key])]),
  );
}

export class UniqueError extends Error {
  readonly code = 'P2002';
}

class Table {
  rows: Row[] = [];
  constructor(
    private readonly name: string,
    private readonly spec: TableSpec,
    private readonly db: MemoryDb,
  ) {}

  private one(where: Where) {
    return this.rows.find((row) => matches(row, where));
  }

  private checkUnique(row: Row, except?: Row) {
    for (const fields of this.spec.uniques) {
      const clash = this.rows.find(
        (other) =>
          other !== except && fields.every((f) => row[f] !== undefined && same(other[f], row[f])),
      );
      if (clash) throw new UniqueError(`${this.name}: ${fields.join(',')} tekil olmalı`);
    }
  }

  private withRelations(row: Row, args: { include?: Record<string, unknown> }): Row {
    const result = clone(row);
    const include = args.include;
    if (!include) return result;
    if (include.slugs) {
      const select = (include.slugs as { select?: Record<string, unknown> }).select;
      result.slugs = this.db.categorySlug.rows
        .filter((s) => s.categoryId === row.id)
        .map((s) => project(s, select));
    }
    if (include._count) {
      const spec = include._count as { select: { attributes: { where?: Where } } };
      result._count = {
        attributes: this.db.attributeDefinition.rows.filter(
          (a) => a.categoryId === row.id && matches(a, spec.select.attributes.where),
        ).length,
      };
    }
    return result;
  }

  findUnique = async (args: { where: Where; select?: Record<string, unknown> }) => {
    const row = this.one(args.where);
    return row ? project(row, args.select) : null;
  };

  findFirst = async (args: { where?: Where; orderBy?: unknown } = {}) => {
    const row = sortRows(
      this.rows.filter((r) => matches(r, args.where)),
      args.orderBy,
    )[0];
    return row ? clone(row) : null;
  };

  findMany = async (
    args: {
      where?: Where;
      orderBy?: unknown;
      select?: Record<string, unknown>;
      include?: Record<string, unknown>;
      take?: number;
    } = {},
  ) => {
    const rows = sortRows(
      this.rows.filter((r) => matches(r, args.where)),
      args.orderBy,
    ).slice(0, args.take ?? Number.POSITIVE_INFINITY);
    return rows.map((row) =>
      args.select ? project(row, args.select) : this.withRelations(row, args),
    );
  };

  count = async (args: { where?: Where } = {}) =>
    this.rows.filter((r) => matches(r, args.where)).length;

  groupBy = async (args: { by: string[]; where?: Where }) => {
    const groups = new Map<string, { row: Row; count: number }>();
    for (const row of this.rows.filter((r) => matches(r, args.where))) {
      const key = JSON.stringify(args.by.map((f) => row[f]));
      const group = groups.get(key) ?? { row, count: 0 };
      group.count += 1;
      groups.set(key, group);
    }
    return [...groups.values()].map(({ row, count }) => ({
      ...Object.fromEntries(args.by.map((f) => [f, row[f]])),
      _count: { _all: count },
    }));
  };

  create = async (args: { data: Row }) => {
    const row = { ...this.spec.defaults(), ...clone(args.data) };
    this.checkUnique(row);
    this.rows.push(row);
    return clone(row);
  };

  createMany = async (args: { data: Row[]; skipDuplicates?: boolean }) => {
    let count = 0;
    for (const data of args.data) {
      try {
        await this.create({ data });
        count += 1;
      } catch (error) {
        if (!(error instanceof UniqueError) || !args.skipDuplicates) throw error;
      }
    }
    return { count };
  };

  update = async (args: { where: Where; data: Row }) => {
    const row = this.one(args.where);
    if (!row) throw new Error(`${this.name}: kayıt yok`);
    const next = { ...row, ...clone(args.data) };
    this.checkUnique(next, row);
    Object.assign(row, next);
    return clone(row);
  };

  updateMany = async (args: { where?: Where; data: Row }) => {
    const rows = this.rows.filter((r) => matches(r, args.where));
    for (const row of rows) Object.assign(row, clone(args.data));
    return { count: rows.length };
  };

  upsert = async (args: { where: Where; create: Row; update: Row }) =>
    this.one(args.where)
      ? this.update({ where: args.where, data: args.update })
      : this.create({ data: args.create });
}

export class MemoryDb {
  readonly category: Table;
  readonly categorySlug: Table;
  readonly attributeDefinition: Table;
  readonly attributeOption: Table;
  readonly translation: Table;
  readonly auditLog: Table;
  readonly user: Table;
  readonly session: Table;
  private readonly tables: Table[];

  constructor() {
    const table = (name: string) => new Table(name, SPECS[name]!, this);
    this.category = table('category');
    this.categorySlug = table('categorySlug');
    this.attributeDefinition = table('attributeDefinition');
    this.attributeOption = table('attributeOption');
    this.translation = table('translation');
    this.auditLog = table('auditLog');
    this.user = table('user');
    this.session = table('session');
    this.tables = [
      this.category,
      this.categorySlug,
      this.attributeDefinition,
      this.attributeOption,
      this.translation,
      this.auditLog,
      this.user,
      this.session,
    ];
  }

  /** Hata olursa tüm tablolar işlem öncesine döner. */
  $transaction = async <T>(fn: (tx: MemoryDb) => Promise<T>): Promise<T> => {
    const snapshot = this.tables.map((t) => clone(t.rows));
    try {
      return await fn(this);
    } catch (error) {
      this.tables.forEach((t, i) => (t.rows = snapshot[i]!));
      throw error;
    }
  };

  /** Yalnızca kategori taşıma sorgusu (yol öneki ve derinlik). */
  $executeRaw = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const sql = strings.join('?');
    if (!sql.includes('UPDATE "Category"')) throw new Error(`Desteklenmeyen sorgu: ${sql}`);
    const [newPath, from, delta, like] = values as [string, number, number, string];
    const prefix = like.slice(0, -1);
    const rows = this.category.rows.filter((r) => (r.path as string).startsWith(prefix));
    for (const row of rows) {
      row.path = newPath + (row.path as string).slice(from - 1);
      row.depth = (row.depth as number) + delta;
    }
    return rows.length;
  };
}

/** `DatabaseRouter` yerine: her markete ayrı bellek içi veritabanı. */
export function memoryRouter() {
  const dbs = { TR: new MemoryDb(), BG: new MemoryDb() };
  return { dbs, router: { db: (market: 'TR' | 'BG') => dbs[market] } };
}
