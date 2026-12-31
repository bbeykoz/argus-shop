import { getMarketConfig } from '@argus/config';
import { LOCALES, type Market } from '@argus/types';
import { Injectable } from '@nestjs/common';
import { mergeAttributes, optionsOwnerId, type AttributeDef } from '../catalog/attribute-schema.js';
import { loadTranslations, type TranslationMap } from '../catalog/translations.js';
import { DeliveryStatsService, type DeliveryTarget } from '../digital/delivery-stats.service.js';
import { digitalDeliveryOf } from '../digital/digital-codes.service.js';
import { isAway, sellsWhileAway } from '../holiday/holiday-rules.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { priceDrop } from '../listings/price-drop.js';
import { PlacesService } from '../places/places.service.js';
import { latestEnds } from '../promotions/promotion-plan.js';
import { VARIANT_AXES, type VariantAxis } from '../variants/variant-rules.js';
import type { DocumentAttribute, DocumentSource } from './search-document.js';

/** Satıcısı bu durumlardaysa ilan herkese açıktır (ilan sayfasıyla aynı kural). */
const VISIBLE_SELLER_STATUSES: readonly string[] = ['ACTIVE', 'RESTRICTED'];

const DAY_MS = 86_400_000;

interface CategoryRow {
  readonly id: string;
  readonly key: string;
  readonly path: string;
  readonly listingType: string;
  readonly enabled: boolean;
  readonly archivedAt: Date | null;
}

const pathIds = (path: string) => path.split('/').filter(Boolean);

/** Bir kaydın bütün dillerdeki `name` değerleri. */
function allNames(map: TranslationMap, id: string): string[] {
  return Object.values(map.get(id)?.get('name') ?? {}).filter((v): v is string => Boolean(v));
}

/**
 * Dizine yazılacak ilanların kaynağını toplu okur (ADR-0019). Önbellek kullanılmaz: kategori
 * görünürlüğü ve adları değiştiği anda doğru belge yazılsın. Herkese açık olmayan ilan
 * (yayında değil, satıcısı askıda veya tatilde, kategorisi kapalı) için `null` döner: belge silinir.
 */
@Injectable()
export class SearchSourceLoader {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly places: PlacesService,
    private readonly deliveries: DeliveryStatsService,
  ) {}

  async load(market: Market, ids: readonly string[]): Promise<Map<string, DocumentSource | null>> {
    const result = new Map<string, DocumentSource | null>(ids.map((id) => [id, null]));
    if (ids.length === 0) return result;
    const db = this.databases.db(market);
    const listings = await db.listing.findMany({
      where: { id: { in: [...ids] }, status: 'ACTIVE' },
    });
    if (listings.length === 0) return result;

    const [sellers, categoryRows] = await Promise.all([
      db.user.findMany({
        where: { id: { in: [...new Set(listings.map((l) => l.sellerId))] } },
        select: { id: true, status: true, type: true, awayUntil: true },
      }),
      db.category.findMany({
        select: {
          id: true,
          key: true,
          path: true,
          listingType: true,
          enabled: true,
          archivedAt: true,
        },
      }) as Promise<CategoryRow[]>,
    ]);
    const sellerById = new Map(sellers.map((s) => [s.id, s]));
    const categoryById = new Map(categoryRows.map((c) => [c.id, c]));
    const visibleChain = (categoryId: string): string[] | null => {
      const category = categoryById.get(categoryId);
      if (!category) return null;
      const chain = pathIds(category.path);
      const visible = chain.every((id) => {
        const row = categoryById.get(id);
        return row !== undefined && row.enabled && row.archivedAt === null;
      });
      return visible ? chain : null;
    };

    const now = new Date();
    // Tatildeki satıcının satılamayan ilanı listelerde görünmez (ADR-0136).
    const onSale = (l: (typeof listings)[number]) =>
      !isAway(sellerById.get(l.sellerId)?.awayUntil, now) ||
      sellsWhileAway(categoryById.get(l.categoryId)?.listingType ?? '', l.attributes);
    const publicListings = listings.filter(
      (l) =>
        onSale(l) &&
        VISIBLE_SELLER_STATUSES.includes(sellerById.get(l.sellerId)?.status ?? '') &&
        visibleChain(l.categoryId) !== null,
    );
    if (publicListings.length === 0) return result;

    const chainIds = [...new Set(publicListings.flatMap((l) => visibleChain(l.categoryId) ?? []))];
    const listingIds = publicListings.map((l) => l.id);
    const sellerIds = [...new Set(publicListings.map((l) => l.sellerId))];
    const { bestSellers, priceDrop: dropRules } = getMarketConfig(market).stores;
    const [
      categoryNames,
      definitions,
      photos,
      promotions,
      stores,
      subscriptions,
      favorites,
      sales,
      priceChanges,
      videos,
      variants,
    ] = await Promise.all([
      loadTranslations(db, 'CATEGORY', chainIds, LOCALES),
      db.attributeDefinition.findMany({
        where: { categoryId: { in: chainIds }, archivedAt: null },
      }) as Promise<AttributeDef[]>,
      db.listingPhoto.findMany({
        where: { listingId: { in: listingIds }, status: 'READY' },
        orderBy: [{ listingId: 'asc' }, { sortOrder: 'asc' }],
        select: { id: true, listingId: true, publicKey: true },
      }),
      db.listingPromotion.findMany({
        where: { listingId: { in: listingIds }, endsAt: { gt: now } },
        select: { listingId: true, kind: true, endsAt: true },
      }),
      db.store.findMany({
        where: { userId: { in: sellerIds } },
        select: { userId: true, slug: true, name: true },
      }),
      db.storeSubscription.findMany({
        where: { userId: { in: sellerIds }, cancelledAt: null, endsAt: { gt: now } },
        select: { userId: true, endsAt: true },
      }),
      db.favorite.groupBy({
        by: ['listingId'],
        where: { listingId: { in: listingIds } },
        _count: { _all: true },
      }),
      // Satılmış sayılan siparişler: ödenmiş; kapıda ödemede teslim edilmiş (parası alınmış).
      db.order.groupBy({
        by: ['listingId'],
        where: {
          listingId: { in: listingIds },
          createdAt: { gt: new Date(now.getTime() - bestSellers.windowDays * DAY_MS) },
          OR: [
            { status: { in: ['DELIVERED', 'COMPLETED'] } },
            {
              status: { in: ['PAID', 'SHIPPED'] },
              fulfillment: { not: 'CASH_ON_DELIVERY' },
            },
          ],
        },
        _sum: { quantity: true },
      }),
      db.listingPriceChange.findMany({
        where: { listingId: { in: listingIds } },
        orderBy: [{ listingId: 'asc' }, { createdAt: 'asc' }],
      }),
      db.listingVideo.findMany({
        where: { listingId: { in: listingIds }, status: 'READY' },
        select: { listingId: true },
      }),
      publicListings.some((l) => l.hasVariants)
        ? db.listingVariant.findMany({
            where: { listingId: { in: listingIds } },
            orderBy: { sortOrder: 'asc' },
            select: { listingId: true, size: true, color: true, stock: true },
          })
        : [],
    ]);
    // Biten beden aramada çıkmaz; hiçbiri kalmadıysa kullanılan eksen boş listedir.
    const variantsOf = new Map<string, Partial<Record<VariantAxis, string[]>>>();
    for (const row of variants) {
      const axes = variantsOf.get(row.listingId) ?? {};
      for (const axis of VARIANT_AXES) {
        if (row[axis] === '') continue;
        const values = (axes[axis] ??= []);
        if (row.stock > 0 && !values.includes(row[axis])) values.push(row[axis]);
      }
      variantsOf.set(row.listingId, axes);
    }
    const withVideo = new Set(videos.map((v) => v.listingId));
    const favoriteCount = new Map(favorites.map((f) => [f.listingId, f._count._all]));
    const soldCount = new Map(sales.map((s) => [s.listingId, s._sum.quantity ?? 0]));
    const changesOf = new Map<string, typeof priceChanges>();
    for (const change of priceChanges) {
      const list = changesOf.get(change.listingId);
      if (list) list.push(change);
      else changesOf.set(change.listingId, [change]);
    }
    // Düşüşte yalnızca yayında geçen süre sayılır; geçmiş yalnızca fiyatı değişenlerde okunur.
    const statusEvents = changesOf.size
      ? await db.listingEvent.findMany({
          where: { listingId: { in: [...changesOf.keys()] } },
          orderBy: { createdAt: 'asc' },
          select: { listingId: true, toStatus: true, createdAt: true },
        })
      : [];
    // Mağaza yalnızca etkin abonelikte; bitiş sorguda karşılaştırılır (ADR-0057).
    const storeOf = new Map(
      stores.flatMap((store) => {
        const ends = subscriptions
          .filter((s) => s.userId === store.userId)
          .map((s) => s.endsAt.getTime());
        return ends.length > 0
          ? [
              [
                store.userId,
                { slug: store.slug, name: store.name, until: new Date(Math.max(...ends)) },
              ] as const,
            ]
          : [];
      }),
    );

    const schemaOf = (chain: readonly string[]) =>
      mergeAttributes(chain.map((id) => definitions.filter((d) => d.categoryId === id)));
    const schemas = new Map(
      publicListings.map((l) => [l.id, schemaOf(visibleChain(l.categoryId)!)]),
    );

    // Seçilen seçeneklerin üç dildeki etiketleri (yalnızca ilanlarda geçen değerler).
    const picked = new Map<string, Set<string>>();
    for (const listing of publicListings) {
      const values: Record<string, unknown> = {
        ...(listing.attributes as Record<string, unknown> | null),
        ...variantsOf.get(listing.id),
      };
      for (const def of schemas.get(listing.id)!) {
        if (def.type !== 'SELECT' && def.type !== 'MULTISELECT') continue;
        const chosen = ([] as unknown[]).concat(values[def.key] ?? []);
        const set = picked.get(optionsOwnerId(def)) ?? new Set<string>();
        for (const value of chosen) if (typeof value === 'string') set.add(value);
        picked.set(optionsOwnerId(def), set);
      }
    }
    const options = picked.size
      ? await db.attributeOption.findMany({
          where: {
            attributeId: { in: [...picked.keys()] },
            value: { in: [...new Set([...picked.values()].flatMap((s) => [...s]))] },
          },
          select: { id: true, attributeId: true, value: true },
        })
      : [];
    const optionNames = await loadTranslations(
      db,
      'OPTION',
      options.map((o) => o.id),
      LOCALES,
    );
    const labels = new Map<string, Map<string, string[]>>();
    for (const option of options) {
      const byValue = labels.get(option.attributeId) ?? new Map<string, string[]>();
      byValue.set(option.value, allNames(optionNames, option.id));
      labels.set(option.attributeId, byValue);
    }

    const deliveryTimes = await this.deliveries.forListings(
      market,
      publicListings.flatMap((l): DeliveryTarget[] => {
        const delivery = digitalDeliveryOf(
          categoryById.get(l.categoryId)!.listingType,
          l.attributes,
        );
        const { id, sellerId, categoryId } = l;
        return delivery ? [{ id, sellerId, categoryId, delivery }] : [];
      }),
    );

    const photoSummary = new Map<
      string,
      { count: number; coverId: string; coverKey: string | null; keys: string[] }
    >();
    for (const photo of photos) {
      const summary = photoSummary.get(photo.listingId) ?? {
        count: 0,
        coverId: photo.id,
        coverKey: photo.publicKey,
        keys: [],
      };
      summary.count += 1;
      if (photo.publicKey) summary.keys.push(photo.publicKey);
      photoSummary.set(photo.listingId, summary);
    }
    // Görsel özet yalnızca vitrin fotoğrafından (ADR-0124).
    const covers = photoSummary.size
      ? await db.listingPhoto.findMany({
          where: { id: { in: [...photoSummary.values()].map((summary) => summary.coverId) } },
          select: { id: true, embedding: true },
        })
      : [];
    const embeddingOf = new Map(covers.map((cover) => [cover.id, cover.embedding ?? null]));
    const photosOf = (listingId: string): DocumentSource['photos'] => {
      const summary = photoSummary.get(listingId);
      if (!summary) return { count: 0, coverKey: null };
      const { coverId, ...rest } = summary;
      return { ...rest, cover: { id: coverId, embedding: embeddingOf.get(coverId) ?? null } };
    };

    for (const listing of publicListings) {
      const chain = visibleChain(listing.categoryId)!;
      const attributes: DocumentAttribute[] = schemas.get(listing.id)!.map((def) => ({
        key: def.key,
        type: def.type,
        labels: labels.get(optionsOwnerId(def)) ?? new Map(),
      }));
      const lineage = listing.placeId ? await this.places.lineage(market, listing.placeId) : [];
      const located = lineage.toReversed().find((p) => p.lat !== null && p.lng !== null);
      result.set(listing.id, {
        listing: { ...listing, delivery: listing.delivery as string[] },
        category: {
          key: categoryById.get(listing.categoryId)!.key,
          path: chain,
          listingType: categoryById.get(listing.categoryId)!.listingType,
          names: chain.flatMap((id) => allNames(categoryNames, id)),
        },
        attributes,
        place:
          lineage.length > 0
            ? {
                path: lineage.map((p) => p.id),
                names: lineage.flatMap((p) => [p.name, p.nameLatin]),
                location: located ? { lat: located.lat!, lng: located.lng! } : null,
              }
            : null,
        sellerBusiness: sellerById.get(listing.sellerId)?.type === 'BUSINESS',
        photos: photosOf(listing.id),
        ...(variantsOf.has(listing.id) ? { variants: variantsOf.get(listing.id)! } : {}),
        hasVideo: withVideo.has(listing.id),
        favoriteCount: favoriteCount.get(listing.id) ?? 0,
        soldCount: soldCount.get(listing.id) ?? 0,
        deliveryTime: deliveryTimes.get(listing.id),
        priceDrop: priceDrop(
          changesOf.get(listing.id) ?? [],
          { ...listing, events: statusEvents.filter((e) => e.listingId === listing.id) },
          dropRules,
          now,
        ),
        promotions: latestEnds(
          promotions.filter((p) => p.listingId === listing.id),
          now,
        ),
        store: storeOf.get(listing.sellerId) ?? null,
      });
    }
    return result;
  }
}
