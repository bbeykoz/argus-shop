import { getMarketConfig, multiBuyShareBps } from '@argus/config';
import { slugify, type MessageKey } from '@argus/i18n';
import type { Locale, Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { MultiBuy, Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { listingCovers } from '../listings/listing-covers.js';
import { StorageService } from '../storage/storage.service.js';
import { StoresService, VISIBLE_STATUSES } from '../stores/stores.service.js';
import type { MultiBuyProgress } from './multi-buy-apply.js';
import type { MultiBuyInput } from './multi-buy.schemas.js';

const DAY = 86_400_000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const LISTED_MAX = 60;
/** Mağazalar rafı: en çok kampanya, kampanya başına örnek ürün; azında raf satırı çizilmez. */
const SHELF_MAX = 12;
const SHELF_PRODUCTS = 3;
const SHELF_MIN_PRODUCTS = 2;
/** Açma formundaki örnek hesap bu ürünlerle yapılır. */
const SAMPLES = 12;
const BY_FAVORITES = [
  { favorites: { _count: 'desc' } },
  { id: 'desc' },
] satisfies Prisma.ListingOrderByWithRelationInput[];

interface CategoryName {
  readonly id: string;
  readonly name: string;
}
type Names = ReadonlyMap<string, CategoryName>;

const conflict = (key: MessageKey) => new AppException(key, HttpStatus.CONFLICT);
const notFound = () => new AppException('payment.errors.multiBuyNotFound', HttpStatus.NOT_FOUND);
const invalid = (field: string, code: string) =>
  new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
    fields: [{ field, code }],
  });

/** Yürürlükte ve mağazası görünür (etkin abonelikli) kampanyalar. */
const running = (now: Date) =>
  ({
    disabledAt: null,
    startsAt: { lte: now },
    endsAt: { gt: now },
    store: visibleStore(now),
  }) satisfies Prisma.MultiBuyWhereInput;
const visibleStore = (now: Date) =>
  ({
    user: {
      status: { in: VISIBLE_STATUSES },
      storeSubscriptions: { some: { cancelledAt: null, endsAt: { gt: now } } },
    },
  }) satisfies Prisma.StoreWhereInput;

/**
 * Çoklu alım indirimi (ADR-0144): mağaza "3 al 2 öde" ya da "3 ve üstü %15" açar; indirim sepette
 * ve ürün sayfasında kendiliğinden uygulanır, satıcı karşılar. Hesap `applyMultiBuys` içindedir.
 */
@Injectable()
export class MultiBuyService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly catalog: CatalogService,
    private readonly stores: StoresService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  /** Satıcıların yürürlükteki kampanyaları (sepet ve sipariş hesabı). */
  async running(
    market: Market,
    sellerIds: readonly string[],
    now = new Date(),
  ): Promise<MultiBuy[]> {
    if (sellerIds.length === 0 || !getMarketConfig(market).multiBuy.enabled) return [];
    return this.databases.db(market).multiBuy.findMany({
      where: { ...running(now), storeUserId: { in: [...new Set(sellerIds)] } },
      orderBy: { id: 'asc' },
      take: LISTED_MAX,
    });
  }

  /** Mağaza ve ürün sayfasının kampanyaları; bilinmeyen mağazada boş. */
  async ofSlug(market: Market, locale: Locale, slug: string, now = new Date()) {
    const store = await this.databases
      .db(market)
      .store.findUnique({ where: { slug }, select: { userId: true } });
    const rows = store ? await this.running(market, [store.userId], now) : [];
    return { items: await this.views(market, locale, rows) };
  }

  /** Sepet ve ödeme sayfası: kampanyalar, verdikleri indirim ve kalan ürün. */
  async progressViews(
    market: Market,
    locale: Locale,
    rows: readonly MultiBuy[],
    progress: readonly MultiBuyProgress[],
  ) {
    const { currency } = getMarketConfig(market);
    const byId = new Map((await this.views(market, locale, rows)).map((view) => [view.id, view]));
    return progress.map(({ id, discountMinor, units, missing }) => ({
      ...byId.get(id)!,
      discount: { amountMinor: discountMinor, currency },
      units,
      missing,
    }));
  }

  /** Kampanyalı mağazalar ve kapsamdaki en sevilen ürünleri. Dijital ürün mağaza sayılmaz. */
  async shelf(market: Market, locale: Locale, now = new Date()) {
    if (!getMarketConfig(market).multiBuy.enabled) return { items: [] };
    const db = this.databases.db(market);
    const rows = await db.multiBuy.findMany({
      where: running(now),
      orderBy: { id: 'desc' },
      take: SHELF_MAX,
      include: { store: { select: { slug: true, name: true, logoKey: true } } },
    });
    const [names, sellable] = await Promise.all([
      this.names(market, locale, rows),
      this.sellable(market),
    ]);
    const found = await Promise.all(
      rows.map(async (row) => {
        const scope = await this.scope(market, row, names);
        if (!scope) return { row, products: [] };
        const products = await db.listing.findMany({
          where: {
            AND: [sellable, scope, { NOT: { delivery: { has: 'DIGITAL' } } }],
            sellerId: row.storeUserId,
          },
          orderBy: BY_FAVORITES,
          take: SHELF_PRODUCTS,
          select: { id: true, title: true, priceMinor: true, currency: true },
        });
        return { row, products };
      }),
    );
    const shown = found.filter(({ products }) => products.length >= SHELF_MIN_PRODUCTS);
    const covers = await listingCovers(
      db,
      this.storage,
      shown.flatMap(({ products }) => products.map((product) => product.id)),
    );
    return {
      items: await Promise.all(
        shown.map(async ({ row, products }) => ({
          ...multiBuyView(row, names),
          store: {
            slug: row.store.slug,
            name: row.store.name,
            logoUrl: await this.stores.logoUrl(row.store),
          },
          products: products.map((product) => ({
            id: product.id,
            slug: slugify(product.title),
            title: product.title,
            cover: covers.get(product.id) ?? null,
            price: { amountMinor: Number(product.priceMinor), currency: product.currency },
          })),
        })),
      ),
    };
  }

  // --- Mağaza paneli -------------------------------------------------------------------------

  async mine(auth: AuthUser, locale: Locale, now = new Date()) {
    const market = auth.market;
    const config = getMarketConfig(market).multiBuy;
    const db = this.databases.db(market);
    const where = { ...(await this.sellable(market)), sellerId: auth.userId };
    const [rows, groups, listings] = await Promise.all([
      db.multiBuy.findMany({
        where: { storeUserId: auth.userId },
        orderBy: { id: 'desc' },
        take: LISTED_MAX,
      }),
      db.listing.groupBy({
        by: ['categoryId'],
        where,
        _count: { _all: true },
      }),
      db.listing.findMany({
        where,
        orderBy: BY_FAVORITES,
        take: SAMPLES,
        select: { id: true, title: true, priceMinor: true, currency: true, categoryId: true },
      }),
    ]);
    // Üst kategori altındaki bütün ürünleri kapsar: sayısı da toplamdır.
    const counts = new Map<string, number>();
    const paths = new Map<string, readonly string[]>();
    for (const { categoryId, _count } of groups) {
      const keys = await this.catalog.categoryKeys(market, categoryId);
      paths.set(categoryId, keys);
      for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + _count._all);
    }
    const categories = await this.categoryNames(market, locale, [...counts.keys()]);
    const covers = await listingCovers(
      db,
      this.storage,
      listings.map((listing) => listing.id),
    );
    return {
      enabled: config.enabled,
      limits: {
        maxActive: config.maxActivePerStore,
        maxQuantity: config.maxQuantity,
        maxShareBps: config.maxShareBps,
        maxDays: config.maxDays,
      },
      products: groups.reduce((total, group) => total + group._count._all, 0),
      categories: [...counts].flatMap(([key, products]) => {
        const category = categories.get(key);
        return category ? [{ key, name: category.name, products }] : [];
      }),
      samples: listings.map((listing) => ({
        id: listing.id,
        title: listing.title,
        cover: covers.get(listing.id) ?? null,
        price: { amountMinor: Number(listing.priceMinor), currency: listing.currency },
        categoryKeys: paths.get(listing.categoryId) ?? [],
      })),
      items: await this.managed(market, locale, rows, now),
    };
  }

  async create(
    auth: AuthUser,
    locale: Locale,
    input: MultiBuyInput,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const market = auth.market;
    const config = getMarketConfig(market).multiBuy;
    const db = this.databases.db(market);
    if (!config.enabled) throw conflict('payment.errors.multiBuyOff');
    const store = await db.store.findFirst({
      where: { userId: auth.userId, ...visibleStore(now) },
      select: { userId: true },
    });
    if (!store) throw conflict('payment.errors.multiBuyStoreInactive');
    const payQuantity = input.kind === 'BUY_PAY' ? input.payQuantity : null;
    const percentBps = input.kind === 'QUANTITY' ? input.percentBps : null;
    const { kind, minQuantity } = input;
    if (minQuantity > config.maxQuantity) throw invalid('minQuantity', 'too_big');
    if (payQuantity !== null && payQuantity >= minQuantity) throw invalid('payQuantity', 'too_big');
    if (multiBuyShareBps({ kind, minQuantity, payQuantity, percentBps }) > config.maxShareBps) {
      throw payQuantity === null
        ? invalid('percentBps', 'too_big')
        : invalid('payQuantity', 'too_small');
    }
    if (input.days > config.maxDays) throw invalid('days', 'too_big');
    const categoryKey = input.categoryKey ?? null;
    if (categoryKey && (await this.catalog.idsByKeys(market, [categoryKey])).length === 0) {
      throw invalid('categoryKey', 'invalid_value');
    }
    const row = await db.$transaction(async (tx) => {
      // Aynı anda gelen iki istek sınırı birlikte aşamasın.
      await tx.$queryRaw`SELECT "userId" FROM "Store" WHERE "userId" = ${auth.userId}::uuid FOR UPDATE`;
      const active = await tx.multiBuy.count({
        where: { storeUserId: auth.userId, disabledAt: null, endsAt: { gt: now } },
      });
      if (active >= config.maxActivePerStore) {
        throw new AppException('payment.errors.multiBuyLimit', HttpStatus.CONFLICT, {
          values: { max: config.maxActivePerStore },
        });
      }
      const created = await tx.multiBuy.create({
        data: {
          storeUserId: auth.userId,
          kind,
          minQuantity,
          payQuantity,
          percentBps,
          categoryKey,
          startsAt: now,
          endsAt: new Date(now.getTime() + input.days * DAY),
        },
      });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.multiBuyCreated,
        actorId: auth.userId,
        targetId: created.id,
        meta,
        metadata: { kind, minQuantity, payQuantity, percentBps, categoryKey },
      });
      return created;
    });
    return (await this.managed(market, locale, [row], now))[0]!;
  }

  /** Kapatılan kampanya yeni siparişte uygulanmaz; açılmış siparişler etkilenmez. */
  async disable(auth: AuthUser, locale: Locale, id: string, meta: RequestMeta, now = new Date()) {
    if (!UUID.test(id)) throw notFound();
    const market = auth.market;
    const row = await this.databases.db(market).$transaction(async (tx) => {
      const found = await tx.multiBuy.findFirst({ where: { id, storeUserId: auth.userId } });
      if (!found) throw notFound();
      if (found.disabledAt) return found;
      const updated = await tx.multiBuy.update({ where: { id }, data: { disabledAt: now } });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.multiBuyDisabled,
        actorId: auth.userId,
        targetId: id,
        meta,
      });
      return updated;
    });
    return (await this.managed(market, locale, [row], now))[0]!;
  }

  // --- Ortak ---------------------------------------------------------------------------------

  private async views(market: Market, locale: Locale, rows: readonly MultiBuy[]) {
    const names = await this.names(market, locale, rows);
    return rows.map((row) => multiBuyView(row, names));
  }

  /** Panel görünümü: kampanyadan ödenen siparişler, cirosu ve verilen indirim. */
  private async managed(market: Market, locale: Locale, rows: readonly MultiBuy[], now: Date) {
    const { currency } = getMarketConfig(market);
    const [views, usage] = await Promise.all([
      this.views(market, locale, rows),
      rows.length === 0
        ? []
        : this.databases.db(market).order.groupBy({
            by: ['multiBuyId'],
            where: {
              multiBuyId: { in: rows.map((row) => row.id) },
              paidAt: { not: null },
              status: { notIn: ['CANCELLED', 'REFUNDED'] },
            },
            _sum: { quantity: true, itemMinor: true, multiBuyMinor: true },
          }),
    ]);
    const byId = new Map(usage.map((group) => [group.multiBuyId, group._sum]));
    return rows.map((row, i) => {
      const sum = byId.get(row.id);
      return {
        ...views[i]!,
        state: stateOf(row, now),
        sold: sum?.quantity ?? 0,
        revenue: { amountMinor: Number(sum?.itemMinor ?? 0n), currency },
        given: { amountMinor: Number(sum?.multiBuyMinor ?? 0n), currency },
        createdAt: row.createdAt.toISOString(),
      };
    });
  }

  private names(market: Market, locale: Locale, rows: readonly MultiBuy[]): Promise<Names> {
    return this.categoryNames(
      market,
      locale,
      rows.flatMap((row) => row.categoryKey ?? []),
    );
  }

  private async categoryNames(
    market: Market,
    locale: Locale,
    wanted: readonly string[],
  ): Promise<Names> {
    if (wanted.length === 0) return new Map();
    const ids = await this.catalog.idsByKeys(market, wanted);
    const [keys, names] = await Promise.all([
      this.catalog.keysById(market, ids),
      this.catalog.categoryNames(market, locale, ids),
    ]);
    return new Map(
      ids.flatMap((id) => {
        const key = keys.get(id);
        return key ? [[key, { id, name: names.get(id) ?? key }] as const] : [];
      }),
    );
  }

  /** Sepetten alınabilen ürünler: güvenli ödemeli, fiyatlı; kapora kategorileri (araç, emlak) hariç. */
  private async sellable(market: Market) {
    const { deposit } = getMarketConfig(market);
    const roots = deposit.enabled ? await this.catalog.idsByKeys(market, deposit.categories) : [];
    const trees = await Promise.all(roots.map((id) => this.catalog.subtree(market, id)));
    return {
      status: 'ACTIVE',
      safePayment: true,
      priceMinor: { not: null },
      categoryId: { notIn: trees.flatMap((ids) => ids ?? []) },
    } satisfies Prisma.ListingWhereInput;
  }

  /** Kampanyanın ürün süzgeci; kategorisi markette kapalıysa null (hiçbir ürüne uymaz). */
  private async scope(market: Market, row: MultiBuy, names: Names) {
    if (row.categoryKey === null) return {};
    const category = names.get(row.categoryKey);
    const ids = category ? await this.catalog.subtree(market, category.id) : null;
    return ids ? { categoryId: { in: ids } } : null;
  }
}

export type MultiBuyState = 'ACTIVE' | 'ENDED' | 'DISABLED';

const stateOf = (row: MultiBuy, now: Date): MultiBuyState =>
  row.disabledAt ? 'DISABLED' : row.endsAt <= now ? 'ENDED' : 'ACTIVE';

export function multiBuyView(row: MultiBuy, names: Names) {
  const category = row.categoryKey === null ? null : names.get(row.categoryKey);
  return {
    id: row.id,
    kind: row.kind,
    minQuantity: row.minQuantity,
    payQuantity: row.payQuantity,
    percentBps: row.percentBps,
    /** Kapsam; null ise mağazanın bütün ürünleri. */
    category:
      row.categoryKey === null
        ? null
        : {
            id: category?.id ?? null,
            key: row.categoryKey,
            name: category?.name ?? row.categoryKey,
          },
    endsAt: row.endsAt.toISOString(),
  };
}
