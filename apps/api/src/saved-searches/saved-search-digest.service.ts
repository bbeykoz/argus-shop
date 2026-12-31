import { getMarketConfig, localizedUrl } from '@argus/config';
import { createTranslator, formatAmountInput } from '@argus/i18n';
import type { Currency, Locale, Market } from '@argus/types';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import { ENV, perMarket, type Env } from '../config/env.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { SearchService } from '../search/search.service.js';
import { savedSearchFiltersSchema, type SavedSearchFilters } from './saved-searches.schemas.js';

/** Tek taramada işlenen en fazla kayıtlı arama (kalanlar ertesi gün). */
export const SAVED_DIGEST_BATCH = 5000;

interface DigestRow {
  readonly id: string;
  readonly userId: string;
  readonly name: string;
  readonly categoryId: string | null;
  readonly filters: unknown;
  readonly since: Date;
}

/**
 * Kayıtlı aramanın açılış adresi: web arama sayfası, kategori ve alan süzgeçleri API adlarıyla.
 * Web sayfası kategori sayfasına yönlendirir (ADR-0021). Biçim web `savedSearchQuery` ile aynı.
 */
export function savedSearchUrl(
  baseUrl: string,
  locale: Locale,
  currency: Currency,
  categoryId: string | null,
  filters: SavedSearchFilters,
): string {
  const url = new URL(localizedUrl(baseUrl, locale, 'search'));
  const set = (key: string, value: string | undefined) => {
    if (value !== undefined) url.searchParams.set(key, value);
  };
  set('q', filters.q);
  set('place', filters.placeId);
  set('draw', filters.drawn);
  if (filters.priceMin !== undefined)
    set('min', formatAmountInput(filters.priceMin, currency, locale));
  if (filters.priceMax !== undefined)
    set('max', formatAmountInput(filters.priceMax, currency, locale));
  if (filters.safePay) set('safe', '1');
  if (filters.photos) set('photos', '1');
  if (filters.store) set('store', '1');
  if (filters.store) set('dept', filters.department);
  if (filters.freeShipping) set('free', '1');
  if (filters.topRated) set('top', '1');
  if (filters.fast) set('fast', '1');
  if (filters.noReplaced) set('norep', '1');
  if (filters.noPaint) set('nopaint', '1');
  if (filters.business !== undefined) set('seller', filters.business ? 'business' : 'individual');
  set('sort', filters.sort);
  set('category', categoryId ?? undefined);
  for (const [key, filter] of Object.entries(filters.attributes ?? {})) {
    if (filter.values?.length) set(`a.${key}`, filter.values.join(','));
    if (filter.min !== undefined) set(`a.${key}.min`, String(filter.min));
    if (filter.max !== undefined) set(`a.${key}.max`, String(filter.max));
  }
  return url.href;
}

/**
 * Kayıtlı aramalarda yeni ilan özeti (Faz 3d): günde bir kez, kullanıcı başına tek bildirim
 * (Faz 4e'den beri bildirim merkezi üzerinden: uygulama içi, e-posta, push tercihe göre).
 * Her arama son özetten (yoksa kayıttan) sonra yayınlanan ilanlarla yeniden çalıştırılır. Yeni
 * ilanı olan aramalar listelenir; bütün işlenen aramaların zamanı ilerletilir.
 */
@Injectable()
export class SavedSearchDigestService {
  private readonly logger = new Logger(SavedSearchDigestService.name);

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly databases: DatabaseRouter,
    private readonly notifications: NotificationsService,
    private readonly search: SearchService,
  ) {}

  /** Bildirimi açık aramalar; etkin kullanıcıların. */
  private rows(market: Market): Promise<DigestRow[]> {
    return this.databases.db(market).$queryRaw<DigestRow[]>`
      SELECT s."id", s."userId", s."name", s."categoryId", s."filters",
             COALESCE(s."lastNotifiedAt", s."createdAt") AS "since"
      FROM "SavedSearch" s
      JOIN "User" u ON u."id" = s."userId"
      WHERE s."notify"
        AND u."status" IN ('ACTIVE', 'RESTRICTED')
      ORDER BY COALESCE(s."lastNotifiedAt", s."createdAt"), s."id"
      LIMIT ${SAVED_DIGEST_BATCH}`;
  }

  /** Arama sonrası yeni ilan sayısı; kategori kapandıysa veya yer silindiyse 0. */
  private async newCount(market: Market, locale: Locale, row: DigestRow): Promise<number> {
    const parsed = savedSearchFiltersSchema.safeParse(row.filters);
    if (!parsed.success) return 0;
    const filters = parsed.data;
    try {
      const result = await this.search.search(
        market,
        locale,
        {
          ...(filters.q ? { q: filters.q } : {}),
          ...(row.categoryId ? { category: row.categoryId } : {}),
          ...(filters.placeId ? { place: filters.placeId } : {}),
          ...(filters.drawn ? { drawn: filters.drawn } : {}),
          ...(filters.priceMin !== undefined ? { priceMin: filters.priceMin } : {}),
          ...(filters.priceMax !== undefined ? { priceMax: filters.priceMax } : {}),
          ...(filters.safePay ? { safePay: true } : {}),
          ...(filters.business !== undefined ? { business: filters.business } : {}),
          ...(filters.photos ? { photos: true } : {}),
          ...(filters.store ? { store: true } : {}),
          ...(filters.store && filters.department ? { department: filters.department } : {}),
          ...(filters.freeShipping ? { freeShipping: true } : {}),
          ...(filters.topRated ? { topRated: true } : {}),
          ...(filters.fast ? { fast: true } : {}),
          ...(filters.noReplaced ? { noReplaced: true } : {}),
          ...(filters.noPaint ? { noPaint: true } : {}),
          sort: 'newest',
          size: 1,
          attributes: filters.attributes ?? {},
        },
        { publishedAfter: row.since },
      );
      return result.total.value;
    } catch (error) {
      if (error instanceof AppException && error.getStatus() === 404) return 0;
      throw error;
    }
  }

  /** Marketin özet taraması; bildirim alan kullanıcı sayısını döner. */
  async digest(market: Market, now = new Date()): Promise<number> {
    const rows = await this.rows(market);
    if (rows.length === 0) return 0;
    const db = this.databases.db(market);
    const users = await db.user.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.userId))] } },
      select: { id: true, locale: true },
    });
    const baseUrl = perMarket(this.env, 'APP_BASE_URL', market);
    const currency = getMarketConfig(market).currency;
    let sent = 0;
    for (const user of users) {
      const locale = user.locale;
      const searches = rows.filter((r) => r.userId === user.id);
      if (searches.length === 0) continue;
      const found: { row: DigestRow; count: number }[] = [];
      for (const row of searches) {
        const count = await this.newCount(market, locale, row);
        if (count > 0) found.push({ row, count });
      }
      // Önce zaman ilerletilir: tarama tekrar çalışırsa aynı ilanlar ikinci kez bildirilmez.
      await db.savedSearch.updateMany({
        where: { id: { in: searches.map((s) => s.id) } },
        data: { lastNotifiedAt: now },
      });
      if (found.length === 0) continue;
      const t = createTranslator(locale);
      await this.notifications.notifySafely(
        { market, userId: user.id },
        {
          type: 'savedSearch',
          data: {
            count: found.length,
            items: found.map(({ row, count }) => ({
              text: t('email.savedSearches.item', { name: row.name, count }),
              url: savedSearchUrl(
                baseUrl,
                locale,
                currency,
                row.categoryId,
                savedSearchFiltersSchema.parse(row.filters),
              ),
            })),
          },
        },
      );
      sent++;
    }
    this.logger.log(`Kayıtlı arama özeti (${market}): ${rows.length} arama, ${sent} bildirim`);
    return sent;
  }
}
