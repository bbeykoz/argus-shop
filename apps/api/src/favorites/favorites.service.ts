import { getMarketConfig } from '@argus/config';
import type { Locale } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { UUID } from '../catalog/catalog.service.js';
import { AppException } from '../common/app.exception.js';
import { idsAfter, inIdOrder } from '../common/title-search.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { PUBLIC_STATUSES } from '../listings/listing-rules.js';
import { ListingsService, PAGE_SIZE } from '../listings/listings.service.js';
import { FavoriteOffersService } from './favorite-offers.service.js';
import {
  arrangeFavorites,
  DEFAULT_FAVORITE_VIEW,
  isDefaultView,
  type FavoriteView,
} from './favorite-view.js';

/** Kullanıcı başına favori sınırı (kötüye kullanım ve fiyat özeti taraması için). */
export const MAX_FAVORITES = 1000;

const listingNotFound = () => new AppException('listing.errors.notFound', HttpStatus.NOT_FOUND);
const listNotFound = () =>
  new AppException('listing.favorites.errors.listNotFound', HttpStatus.NOT_FOUND);
const isUniqueViolation = (error: unknown) =>
  (error as { code?: unknown } | null)?.code === 'P2002';

/** `?list=` değeri: liste kimliği, `none` (listesizler) veya hepsi. */
export type ListFilter = string | 'none' | undefined;

/**
 * Favoriler ve favori listeleri (Faz 2e). Kullanıcı yalnızca kendi marketinin yayındaki
 * ilanlarını ekler; ilan sonradan yayından kalkarsa favoride "yayında değil" olarak görünür.
 */
@Injectable()
export class FavoritesService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly listings: ListingsService,
    private readonly offers: FavoriteOffersService,
  ) {}

  async list(
    auth: AuthUser,
    locale: Locale,
    list: ListFilter,
    cursor?: string,
    view: FavoriteView = DEFAULT_FAVORITE_VIEW,
  ) {
    if (list && list !== 'none') await this.ownList(auth, list);
    const rows = await this.rows(
      auth,
      list === 'none' ? { listId: null } : list ? { listId: list } : {},
      cursor && UUID.test(cursor) ? cursor : undefined,
      view,
    );
    const page = rows.slice(0, PAGE_SIZE);
    const visible = page.filter((f) => PUBLIC_STATUSES.includes(f.listing.status));
    const [listingCards, offers] = await Promise.all([
      this.listings.cards(
        auth.market,
        locale,
        visible.map((f) => f.listing),
      ),
      this.offers.live(
        auth,
        visible.map((f) => f.listingId),
      ),
    ]);
    const cards = new Map(listingCards.map((card) => [card.id, card]));
    return {
      items: page.map((f) => ({
        id: f.id,
        listingId: f.listingId,
        listId: f.listId,
        notify: f.notify,
        note: f.note ?? null,
        createdAt: f.createdAt.toISOString(),
        priceAtSave:
          f.priceAtSave === null
            ? null
            : { amountMinor: Number(f.priceAtSave), currency: f.listing.currency },
        // Yayından kalkan (veya reddedilen) ilanın içeriği gösterilmez.
        listing: cards.get(f.listingId) ?? null,
        // Satıcının favorileyenlere verdiği süreli fiyat (ADR-0130).
        offer: offers.get(f.listingId) ?? null,
      })),
      nextCursor: rows.length > PAGE_SIZE ? (page.at(-1)?.id ?? null) : null,
    };
  }

  /**
   * Sayfanın kayıtları (bir fazlasıyla). Arama, sıra veya süzgeç varsa kişinin bütün favorilerine
   * bellekte bakılır: sayı `MAX_FAVORITES` ile sınırlıdır.
   */
  private async rows(
    auth: AuthUser,
    filter: { readonly listId?: string | null },
    cursor: string | undefined,
    view: FavoriteView,
  ) {
    const db = this.databases.db(auth.market);
    const where = { userId: auth.userId, ...filter };
    const orderBy = [{ createdAt: 'desc' as const }, { id: 'desc' as const }];
    if (isDefaultView(view)) {
      return db.favorite.findMany({
        where,
        include: { listing: true },
        orderBy,
        take: PAGE_SIZE + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
    }
    const all = await db.favorite.findMany({
      where,
      orderBy,
      take: MAX_FAVORITES,
      select: {
        id: true,
        note: true,
        priceAtSave: true,
        listing: { select: { title: true, status: true, priceMinor: true } },
      },
    });
    const ids = idsAfter(
      arrangeFavorites(all, view).map((row) => row.id),
      cursor,
      PAGE_SIZE + 1,
    );
    const rows = await db.favorite.findMany({
      where: { id: { in: ids } },
      include: { listing: true },
    });
    return inIdOrder(rows, ids);
  }

  /** İlan sayfası: kişinin favorisinde mi ve notu. */
  async one(auth: AuthUser, listingId: string) {
    if (!UUID.test(listingId)) throw listingNotFound();
    const row = await this.databases.db(auth.market).favorite.findUnique({
      where: { userId_listingId: { userId: auth.userId, listingId } },
      select: { note: true },
    });
    return { favorite: row !== null, note: row?.note ?? null };
  }

  /** Verilen ilanlardan favoride olanlar (kart ve ilan sayfasındaki kalp düğmesi). */
  async contains(auth: AuthUser, ids: readonly string[]): Promise<string[]> {
    if (ids.length === 0) return [];
    const rows = await this.databases.db(auth.market).favorite.findMany({
      where: { userId: auth.userId, listingId: { in: [...ids] } },
      select: { listingId: true },
    });
    return rows.map((r) => r.listingId);
  }

  /** Ekler veya (zaten favorideyse) listesini ve notunu değiştirir; idempotent. */
  async add(
    auth: AuthUser,
    listingId: string,
    {
      listId,
      note,
    }: {
      readonly listId?: string | null | undefined;
      readonly note?: string | null | undefined;
    } = {},
  ) {
    if (!UUID.test(listingId)) throw listingNotFound();
    const db = this.databases.db(auth.market);
    const listing = await db.listing.findUnique({
      where: { id: listingId },
      select: { status: true, sellerId: true, priceMinor: true },
    });
    if (!listing || !PUBLIC_STATUSES.includes(listing.status)) throw listingNotFound();
    if (listing.sellerId === auth.userId) {
      throw new AppException('listing.favorites.errors.ownListing', HttpStatus.CONFLICT);
    }
    if (listId) await this.ownList(auth, listId);
    const existing = await db.favorite.findUnique({
      where: { userId_listingId: { userId: auth.userId, listingId } },
      select: { id: true },
    });
    if (!existing) {
      const count = await db.favorite.count({ where: { userId: auth.userId } });
      if (count >= MAX_FAVORITES) {
        throw new AppException('listing.favorites.errors.tooMany', HttpStatus.CONFLICT, {
          values: { max: MAX_FAVORITES },
        });
      }
    }
    const row = await db.favorite.upsert({
      where: { userId_listingId: { userId: auth.userId, listingId } },
      create: {
        userId: auth.userId,
        listingId,
        listId: listId ?? null,
        priceAtSave: listing.priceMinor,
        ...(note ? { note } : {}),
      },
      update: {
        ...(listId === undefined ? {} : { listId }),
        ...(note === undefined ? {} : { note }),
      },
    });
    return {
      id: row.id,
      listingId,
      listId: row.listId,
      notify: row.notify,
      note: row.note ?? null,
    };
  }

  async update(
    auth: AuthUser,
    listingId: string,
    input: {
      readonly listId?: string | null | undefined;
      readonly notify?: boolean | undefined;
      readonly note?: string | null | undefined;
    },
  ) {
    if (!UUID.test(listingId)) throw listingNotFound();
    if (input.listId) await this.ownList(auth, input.listId);
    const { count } = await this.databases.db(auth.market).favorite.updateMany({
      where: { userId: auth.userId, listingId },
      data: {
        ...(input.listId !== undefined ? { listId: input.listId } : {}),
        ...(input.notify !== undefined ? { notify: input.notify } : {}),
        ...(input.note !== undefined ? { note: input.note } : {}),
      },
    });
    if (count === 0) throw listingNotFound();
  }

  async remove(auth: AuthUser, listingId: string): Promise<void> {
    if (!UUID.test(listingId)) return;
    await this.databases
      .db(auth.market)
      .favorite.deleteMany({ where: { userId: auth.userId, listingId } });
  }

  /** Bütün favorilerde fiyat düşüşü e-postasını açar veya kapatır. */
  async setNotifyAll(auth: AuthUser, notify: boolean): Promise<void> {
    await this.databases
      .db(auth.market)
      .favorite.updateMany({ where: { userId: auth.userId }, data: { notify } });
  }

  // --- Listeler -----------------------------------------------------------------------------

  async lists(auth: AuthUser) {
    const db = this.databases.db(auth.market);
    const [rows, unlisted] = await Promise.all([
      db.favoriteList.findMany({
        where: { userId: auth.userId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: { _count: { select: { favorites: true } } },
      }),
      db.favorite.count({ where: { userId: auth.userId, listId: null } }),
    ]);
    return {
      items: rows.map((r) => ({ id: r.id, name: r.name, count: r._count.favorites })),
      unlisted,
    };
  }

  async createList(auth: AuthUser, name: string) {
    const db = this.databases.db(auth.market);
    const max = getMarketConfig(auth.market).listing.maxFavoriteLists;
    if ((await db.favoriteList.count({ where: { userId: auth.userId } })) >= max) {
      throw new AppException('listing.favorites.errors.tooManyLists', HttpStatus.CONFLICT, {
        values: { max },
      });
    }
    try {
      const row = await db.favoriteList.create({ data: { userId: auth.userId, name } });
      return { id: row.id, name: row.name, count: 0 };
    } catch (error) {
      throw isUniqueViolation(error) ? duplicateName() : error;
    }
  }

  async renameList(auth: AuthUser, id: string, name: string): Promise<void> {
    await this.ownList(auth, id);
    try {
      await this.databases.db(auth.market).favoriteList.update({ where: { id }, data: { name } });
    } catch (error) {
      throw isUniqueViolation(error) ? duplicateName() : error;
    }
  }

  /** Liste silinir; içindeki favoriler listesiz kalır (şemada SetNull). */
  async removeList(auth: AuthUser, id: string): Promise<void> {
    if (!UUID.test(id)) return;
    await this.databases
      .db(auth.market)
      .favoriteList.deleteMany({ where: { id, userId: auth.userId } });
  }

  private async ownList(auth: AuthUser, id: string): Promise<void> {
    if (!UUID.test(id)) throw listNotFound();
    const row = await this.databases
      .db(auth.market)
      .favoriteList.findFirst({ where: { id, userId: auth.userId }, select: { id: true } });
    if (!row) throw listNotFound();
  }
}

const duplicateName = () =>
  new AppException('listing.favorites.errors.duplicateList', HttpStatus.CONFLICT, {
    fields: [{ field: 'name', code: 'duplicate' }],
  });
