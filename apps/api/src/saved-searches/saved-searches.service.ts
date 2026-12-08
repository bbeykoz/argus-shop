import { getMarketConfig } from '@argus/config';
import type { Locale } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CatalogService, UUID } from '../catalog/catalog.service.js';
import { AppException } from '../common/app.exception.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { savedSearchFiltersSchema, type SavedSearchFilters } from './saved-searches.schemas.js';

const notFound = () =>
  new AppException('listing.savedSearches.errors.notFound', HttpStatus.NOT_FOUND);

export interface SavedSearchInput {
  readonly name: string;
  readonly categoryId?: string | null | undefined;
  readonly filters: SavedSearchFilters;
  readonly notify?: boolean | undefined;
}

/**
 * Kayıtlı aramalar (Faz 2e; süzgeçler Faz 3c'de arama API'siyle genişledi). "Yeni ilan" e-posta
 * özeti Faz 3d'de, uygulama içi bildirim Faz 4'te.
 */
@Injectable()
export class SavedSearchesService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly catalog: CatalogService,
  ) {}

  async list(auth: AuthUser, locale: Locale) {
    const rows = await this.databases.db(auth.market).savedSearch.findMany({
      where: { userId: auth.userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const categories = new Map<string, { id: string; name: string; slug: string } | null>();
    for (const id of new Set(rows.map((r) => r.categoryId).filter((v): v is string => !!v))) {
      // Kategori sonradan kapatılırsa arama kalır, kategori bilgisi boş döner.
      const category = await this.catalog
        .listingCategory(auth.market, locale, id)
        .catch(() => null);
      categories.set(id, category?.path.at(-1) ?? null);
    }
    return {
      items: rows.map((r) => {
        const filters = savedSearchFiltersSchema.safeParse(r.filters);
        return {
          id: r.id,
          name: r.name,
          categoryId: r.categoryId,
          category: r.categoryId ? (categories.get(r.categoryId) ?? null) : null,
          filters: filters.success ? filters.data : {},
          notify: r.notify,
          createdAt: r.createdAt.toISOString(),
        };
      }),
    };
  }

  async create(auth: AuthUser, input: SavedSearchInput) {
    const db = this.databases.db(auth.market);
    const max = getMarketConfig(auth.market).listing.maxSavedSearches;
    if ((await db.savedSearch.count({ where: { userId: auth.userId } })) >= max) {
      throw new AppException('listing.savedSearches.errors.tooMany', HttpStatus.CONFLICT, {
        values: { max },
      });
    }
    if (input.categoryId && !(await this.catalog.subtree(auth.market, input.categoryId))) {
      throw new AppException('catalog.errors.categoryNotFound', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'categoryId', code: 'not_found' }],
      });
    }
    const row = await db.savedSearch.create({
      data: {
        userId: auth.userId,
        name: input.name,
        categoryId: input.categoryId ?? null,
        filters: input.filters,
        notify: input.notify ?? true,
      },
    });
    return { id: row.id };
  }

  async update(
    auth: AuthUser,
    id: string,
    input: { readonly name?: string | undefined; readonly notify?: boolean | undefined },
  ): Promise<void> {
    if (!UUID.test(id)) throw notFound();
    const { count } = await this.databases.db(auth.market).savedSearch.updateMany({
      where: { id, userId: auth.userId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.notify !== undefined ? { notify: input.notify } : {}),
      },
    });
    if (count === 0) throw notFound();
  }

  async remove(auth: AuthUser, id: string): Promise<void> {
    if (!UUID.test(id)) return;
    await this.databases
      .db(auth.market)
      .savedSearch.deleteMany({ where: { id, userId: auth.userId } });
  }
}
