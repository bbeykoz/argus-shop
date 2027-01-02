import { getMarketConfig, isDepositCategory } from '@argus/config';
import type { MessageKey } from '@argus/i18n';
import type { Locale, Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CatalogService, UUID } from '../catalog/catalog.service.js';
import { AppException, type FieldIssue } from '../common/app.exception.js';
import { reopenListing } from '../digital/code-stock.js';
import { Prisma, type Listing } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { listingThumbs } from '../listings/listing-covers.js';
import { StorageService } from '../storage/storage.service.js';
import { hasActiveStore, STOCK_OPEN, stockableListing } from '../stores/store-stock.js';
import {
  VARIANT_AXES,
  variantIssues,
  variantKey,
  type VariantAxisView,
  type VariantInput,
} from './variant-rules.js';

const fail = (key: MessageKey, status = HttpStatus.CONFLICT) => new AppException(key, status);
const validation = (fields: readonly FieldIssue[]) =>
  new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, { fields });

export interface SaveVariants {
  readonly items: readonly VariantInput[];
  /** Satıcının formda gördüğü seçenekler ve adetleri: değiştiyse üzerine yazılmaz. */
  readonly expected: Readonly<Record<string, number>>;
  /** Fotoğrafların rengi (ADR-0152); yazılmazsa kayıtlı renkler durur, yazılmayan fotoğraf renksizdir. */
  readonly photos?: Readonly<Record<string, string>> | undefined;
}

/**
 * Mağaza ürününün beden ve renk seçenekleri (ADR-0138). Her seçeneğin kendi stoğu vardır; ilanın
 * stoğu bunların toplamıdır ve ikisi aynı işlemde değişir. İlanın fiyatı en ucuz seçeneğindir;
 * ötekiler fark ekler, fotoğraf bir renge bağlanabilir (ADR-0152).
 */
@Injectable()
export class VariantsService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly catalog: CatalogService,
    private readonly storage: StorageService,
  ) {}

  /** Satıcının düzenleyicisi: kategorinin eksenleri ve kayıtlı seçenekler. */
  async editor(auth: AuthUser, locale: Locale, listingId: string) {
    const { market } = auth;
    const listing = await this.owned(auth, listingId);
    const db = this.databases.db(market);
    const [axes, rows, photos] = await Promise.all([
      this.axes(market, locale, listing.categoryId),
      db.listingVariant.findMany({
        where: { listingId: listing.id },
        orderBy: { sortOrder: 'asc' },
      }),
      listingThumbs(db, this.storage, listing.id),
    ]);
    const { stock } = getMarketConfig(market).stores;
    return {
      axes: (await this.stockable(market, listing)) ? axes : [],
      items: rows.map(({ id, size, color, stock: count, extraMinor }) => ({
        id,
        size,
        color,
        stock: count,
        extraMinor: Number(extraMinor),
      })),
      photos,
      price:
        listing.priceMinor === null
          ? null
          : { amountMinor: Number(listing.priceMinor), currency: listing.currency },
      maxVariants: stock.maxVariants,
      maxStock: stock.max,
    };
  }

  /**
   * Seçenekleri bütün olarak yazar: listede olmayan kaldırılır. İlan satırı kilitlenir; bu arada
   * satış olduysa hiçbir şey yazılmaz (aşırı satış olmaz). Liste boşsa ürün seçeneksiz olur ve
   * toplam stoğu kalır. Mağazası biten satıcı yalnızca azaltabilir.
   */
  async save(auth: AuthUser, listingId: string, input: SaveVariants, now = new Date()) {
    const { market } = auth;
    const db = this.databases.db(market);
    const owned = await this.owned(auth, listingId);
    if (!(await this.stockable(market, owned))) throw fail('listing.errors.stockStoreOnly');
    const config = getMarketConfig(market);
    const { stock: rules } = config.stores;
    // Doğrulamada etiket gerekmez: dil sonucu değiştirmez.
    const axes = await this.axes(market, 'tr', owned.categoryId);
    const issues = variantIssues(input.items, axes, {
      maxVariants: rules.maxVariants,
      maxStock: rules.max,
      maxExtraMinor:
        owned.priceMinor === null ? 0 : config.listing.maxPriceMinor - Number(owned.priceMinor),
    });
    const colors = [...new Set(input.items.flatMap((item) => item.color ?? []))];
    for (const [id, color] of Object.entries(input.photos ?? {})) {
      if (!colors.includes(color)) issues.push({ field: `photos.${id}`, code: 'invalid_value' });
    }
    if (issues.length > 0) throw validation(issues);
    const active = await hasActiveStore(db, owned.sellerId, now);

    return db.$transaction(async (tx) => {
      await tx.$queryRaw(
        Prisma.sql`SELECT "id" FROM "Listing" WHERE "id" = ${owned.id}::uuid FOR UPDATE`,
      );
      const listing = await tx.listing.findUniqueOrThrow({ where: { id: owned.id } });
      if (!STOCK_OPEN.includes(listing.status)) throw fail('listing.errors.invalidTransition');
      const current = await tx.listingVariant.findMany({ where: { listingId: listing.id } });
      const seen = Object.entries(input.expected);
      if (
        seen.length !== current.length ||
        current.some((row) => input.expected[row.id] !== row.stock)
      ) {
        throw fail('listing.errors.stockChanged');
      }
      const known = new Map(current.map((row) => [variantKey(row), row]));
      const wanted = input.items.map((item, sortOrder) => ({
        size: item.size ?? '',
        color: item.color ?? '',
        stock: item.stock,
        extraMinor: BigInt(item.extraMinor ?? 0),
        sortOrder,
      }));
      const grows = wanted.some((item) => item.stock > (known.get(variantKey(item))?.stock ?? -1));
      if (grows && !active) throw fail('listing.errors.stockStoreOnly');

      const kept = new Set(wanted.map(variantKey));
      const removed = current.filter((row) => !kept.has(variantKey(row))).map((row) => row.id);
      if (removed.length > 0) {
        await tx.listingVariant.deleteMany({ where: { id: { in: removed } } });
      }
      for (const { stock, extraMinor, sortOrder, ...values } of wanted) {
        const row = known.get(variantKey(values));
        if (row) {
          await tx.listingVariant.update({
            where: { id: row.id },
            data: { stock, extraMinor, sortOrder },
          });
        } else {
          await tx.listingVariant.create({
            data: { listingId: listing.id, ...values, stock, extraMinor, sortOrder },
          });
        }
      }
      // Kaldırılan rengin fotoğrafı ortak fotoğraf olur.
      await tx.listingPhoto.updateMany({
        where: {
          listingId: listing.id,
          color: input.photos ? { not: null } : { notIn: colors },
        },
        data: { color: null },
      });
      for (const color of input.photos ? colors : []) {
        const ids = Object.entries(input.photos!).flatMap(([id, own]) => (own === color ? id : []));
        if (ids.length === 0) continue;
        await tx.listingPhoto.updateMany({
          where: { listingId: listing.id, id: { in: ids } },
          data: { color },
        });
      }
      const total =
        wanted.length > 0 ? wanted.reduce((sum, item) => sum + item.stock, 0) : listing.stock;
      await tx.listing.update({
        where: { id: listing.id },
        data: {
          hasVariants: wanted.length > 0,
          stock: total,
          attributes: withFirst(listing.attributes, wanted),
        },
      });
      if ((total ?? 0) > 0 && listing.status === 'SOLD') {
        await reopenListing(tx, listing, auth.userId, now);
      }
      return { stock: total, count: wanted.length };
    });
  }

  /** Kategorinin seçenek olabilen alanları: beden ve renk. */
  axes(market: Market, locale: Locale, categoryId: string): Promise<VariantAxisView[]> {
    return this.catalog.selectAttributes(market, locale, categoryId, VARIANT_AXES);
  }

  private async owned(auth: AuthUser, listingId: string): Promise<Listing> {
    const listing = UUID.test(listingId)
      ? await this.databases.db(auth.market).listing.findUnique({ where: { id: listingId } })
      : null;
    if (listing?.sellerId !== auth.userId) {
      throw fail('listing.errors.notFound', HttpStatus.NOT_FOUND);
    }
    return listing;
  }

  private async stockable(market: Market, listing: Listing): Promise<boolean> {
    const keys = await this.catalog.categoryKeys(market, listing.categoryId);
    return stockableListing(listing, isDepositCategory(getMarketConfig(market).deposit, keys));
  }
}

/**
 * Kategoride zorunlu olan beden tek değerlidir: seçenekli üründe ilk seçeneğin değeri yazılır.
 * İlan sayfası bu alanları göstermez, seçiciyi gösterir.
 */
function withFirst(
  attributes: Prisma.JsonValue,
  wanted: readonly { readonly size: string; readonly color: string }[],
): Prisma.InputJsonObject {
  const next = { ...(attributes as Prisma.InputJsonObject | null) };
  const first = wanted[0];
  if (!first) return next;
  for (const axis of VARIANT_AXES) {
    if (first[axis] === '') continue;
    if (!wanted.some((item) => item[axis] === next[axis])) next[axis] = first[axis];
  }
  return next;
}
