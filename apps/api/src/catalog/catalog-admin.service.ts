import { randomUUID } from 'node:crypto';
import { reservedSegments } from '@argus/config';
import { slugify } from '@argus/i18n';
import { LOCALES, type Locale, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuditAction, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { AttributeOption, Prisma, Translation } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import {
  mergeAttributes,
  optionsOwnerId,
  type AttributeDef,
  type AttributeType,
} from './attribute-schema.js';
import { StorageService } from '../storage/storage.service.js';
import { batches } from './batches.js';
import { catalogImageUrls } from './catalog-images.service.js';
import { CatalogService, UUID, type ListingType } from './catalog.service.js';
import { CsvError, parseCsv } from './csv.js';
import { loadTranslations, writeTranslations, type LocalizedText } from './translations.js';

export type { ListingType } from './catalog.service.js';
type Tx = Prisma.TransactionClient;

export interface CategoryInput {
  readonly key: string;
  readonly parentId?: string | null | undefined;
  readonly listingType?: ListingType | undefined;
  readonly icon?: string | null | undefined;
  readonly sortOrder?: number | undefined;
  readonly enabled?: boolean | undefined;
  readonly names: Readonly<Record<Locale, string>>;
  readonly slugs?: LocalizedText | undefined;
}

export interface CategoryUpdate {
  readonly parentId?: string | null | undefined;
  readonly listingType?: ListingType | undefined;
  readonly icon?: string | null | undefined;
  readonly sortOrder?: number | undefined;
  readonly enabled?: boolean | undefined;
  readonly names?: LocalizedText | undefined;
  readonly slugs?: LocalizedText | undefined;
}

export interface AttributeInput {
  readonly key: string;
  readonly type: AttributeType;
  readonly required?: boolean | undefined;
  readonly filterable?: boolean | undefined;
  readonly dependsOn?: string | null | undefined;
  readonly min?: number | null | undefined;
  readonly max?: number | null | undefined;
  readonly maxLength?: number | null | undefined;
  readonly sortOrder?: number | undefined;
  readonly names: Readonly<Record<Locale, string>>;
  readonly units?: LocalizedText | undefined;
  readonly hints?: LocalizedText | undefined;
}

export type AttributeUpdate = Partial<Omit<AttributeInput, 'key' | 'type' | 'names'>> & {
  readonly names?: LocalizedText | undefined;
};

export interface OptionInput {
  readonly value: string;
  readonly parentValue?: string | undefined;
  readonly labels: Readonly<Record<Locale, string>>;
  readonly sortOrder?: number | undefined;
}

export const MAX_IMPORT_ROWS = 2000;
const CSV_HEADER = ['value', 'parent', 'tr', 'bg', 'en'];

const categoryNotFound = () =>
  new AppException('catalog.errors.categoryNotFound', HttpStatus.NOT_FOUND);
const attributeNotFound = () =>
  new AppException('catalog.errors.attributeNotFound', HttpStatus.NOT_FOUND);
const optionNotFound = () =>
  new AppException('catalog.errors.optionNotFound', HttpStatus.NOT_FOUND);
const keyTaken = (field: string) =>
  new AppException('catalog.errors.keyTaken', HttpStatus.CONFLICT, {
    fields: [{ field, code: 'taken' }],
  });
const slugTaken = (locale: Locale) =>
  new AppException('catalog.errors.slugTaken', HttpStatus.CONFLICT, {
    values: { locale },
    fields: [{ field: `slugs.${locale}`, code: 'taken' }],
  });

/** Kategori kimliklerini yoldan çıkarır: `/a/b/` → [a, b]. */
export function pathIds(path: string): string[] {
  return path.split('/').filter(Boolean);
}

/**
 * Katalog yönetimi (ADR-0010). Kayıtlar silinmez, arşivlenir. Her değişiklik denetim kaydına
 * yazılır ve okuma önbelleği temizlenir. İki marketin veritabanı tek işlemde birleşmez; markete
 * kopyalama hedef markette tek işlemdir.
 */
@Injectable()
export class CatalogAdminService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly catalog: CatalogService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  // --- Kategoriler ------------------------------------------------------------------------

  async listCategories(market: Market) {
    const db = this.databases.db(market);
    const rows = await db.category.findMany({
      where: { archivedAt: null },
      orderBy: [{ depth: 'asc' }, { sortOrder: 'asc' }],
      include: {
        slugs: { select: { locale: true, slug: true } },
        _count: { select: { attributes: { where: { archivedAt: null } } } },
      },
    });
    const names = await loadTranslations(
      db,
      'CATEGORY',
      rows.map((r) => r.id),
    );
    return rows.map((row) => ({
      id: row.id,
      key: row.key,
      parentId: row.parentId,
      depth: row.depth,
      listingType: row.listingType,
      icon: row.icon,
      sortOrder: row.sortOrder,
      enabled: row.enabled,
      names: names.get(row.id)?.get('name') ?? {},
      slugs: Object.fromEntries(row.slugs.map((s) => [s.locale, s.slug])),
      attributeCount: row._count.attributes,
      imageUrl: catalogImageUrls(this.storage, row.imageKey).imageUrl,
    }));
  }

  async createCategory(market: Market, input: CategoryInput, actor: AuthUser, meta: RequestMeta) {
    const db = this.databases.db(market);
    const id = randomUUID();
    await db.$transaction(async (tx) => {
      if (await tx.category.findUnique({ where: { key: input.key }, select: { id: true } })) {
        throw keyTaken('key');
      }
      const parent = input.parentId ? await this.activeCategory(tx, input.parentId) : null;
      const listingType = input.listingType ?? parent?.listingType;
      if (!listingType) {
        throw new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
          fields: [{ field: 'listingType', code: 'invalid_type' }],
        });
      }
      await tx.category.create({
        data: {
          id,
          key: input.key,
          parentId: parent?.id ?? null,
          path: `${parent?.path ?? '/'}${id}/`,
          depth: (parent?.depth ?? -1) + 1,
          listingType,
          icon: input.icon ?? null,
          sortOrder: input.sortOrder ?? 0,
          enabled: input.enabled ?? true,
        },
      });
      await writeTranslations(tx, 'CATEGORY', id, 'name', input.names);
      await this.assignSlugs(tx, id, parent?.id ?? null, input.names, input.slugs ?? {});
      await this.record(tx, market, AUDIT_ACTIONS.categoryCreated, actor, meta, id, {
        key: input.key,
      });
    });
    this.catalog.invalidate(market);
    return { id };
  }

  async updateCategory(
    market: Market,
    id: string,
    input: CategoryUpdate,
    actor: AuthUser,
    meta: RequestMeta,
  ) {
    const db = this.databases.db(market);
    await db.$transaction(async (tx) => {
      const category = await this.activeCategory(tx, id);
      if (input.parentId !== undefined && input.parentId !== category.parentId) {
        await this.move(tx, category, input.parentId);
      }
      await tx.category.update({
        where: { id },
        data: {
          ...(input.listingType ? { listingType: input.listingType } : {}),
          ...(input.icon !== undefined ? { icon: input.icon } : {}),
          ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
          ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        },
      });
      if (input.names) await writeTranslations(tx, 'CATEGORY', id, 'name', input.names);
      if (input.slugs) await this.assignSlugs(tx, id, category.parentId, {}, input.slugs);
      await this.record(tx, market, AUDIT_ACTIONS.categoryUpdated, actor, meta, id, {
        fields: Object.keys(input),
      });
    });
    this.catalog.invalidate(market);
  }

  /** Kategoriyi ve alt ağacını arşivler (ilanları bozmadan gizler). */
  async archiveCategory(market: Market, id: string, actor: AuthUser, meta: RequestMeta) {
    const db = this.databases.db(market);
    await db.$transaction(async (tx) => {
      const category = await this.activeCategory(tx, id);
      const { count } = await tx.category.updateMany({
        where: { path: { startsWith: category.path }, archivedAt: null },
        data: { archivedAt: new Date(), enabled: false },
      });
      await this.record(tx, market, AUDIT_ACTIONS.categoryArchived, actor, meta, id, { count });
    });
    this.catalog.invalidate(market);
  }

  private async activeCategory(tx: Tx, id: string) {
    const category = UUID.test(id) ? await tx.category.findUnique({ where: { id } }) : null;
    if (!category || category.archivedAt) throw categoryNotFound();
    return category;
  }

  /** Alt ağacın yolunu ve derinliğini tek sorguda günceller; döngü oluşturan taşıma reddedilir. */
  private async move(
    tx: Tx,
    category: { id: string; path: string; depth: number },
    parentId: string | null,
  ) {
    const invalid = () => new AppException('catalog.errors.invalidParent', HttpStatus.BAD_REQUEST);
    let parent: { path: string; depth: number; archivedAt: Date | null } | null = null;
    if (parentId !== null) {
      parent = UUID.test(parentId)
        ? await tx.category.findUnique({ where: { id: parentId } })
        : null;
      if (!parent || parent.archivedAt || parent.path.startsWith(category.path)) throw invalid();
    }
    const newPath = `${parent?.path ?? '/'}${category.id}/`;
    const delta = (parent?.depth ?? -1) + 1 - category.depth;
    // `from` sayı olmalı: metin parametresiyle substring regex sürümüne düşer.
    await tx.$executeRaw`
      UPDATE "Category"
      SET "path" = ${newPath} || substring("path" from ${category.path.length + 1}::int),
          "depth" = "depth" + ${delta}::int
      WHERE "path" LIKE ${`${category.path}%`}`;
    await tx.category.update({ where: { id: category.id }, data: { parentId } });
  }

  /**
   * Adres parçaları: verilmişse o, yoksa addan üretilir. Verilen parça doluysa hata; üretilen
   * parça doluysa üst kategorinin parçasıyla, gerekirse sayıyla ayrıştırılır.
   */
  private async assignSlugs(
    tx: Tx,
    categoryId: string,
    parentId: string | null,
    names: LocalizedText,
    explicit: LocalizedText,
  ) {
    for (const locale of LOCALES) {
      const given = explicit[locale];
      const name = names[locale];
      if (given === undefined && name === undefined) continue;
      const reserved = reservedSegments(locale);
      const taken = async (slug: string) => {
        // Sabit sayfa yolu (`/tr/arama`) kategori adresi olamaz: kategoriler kökte (Faz 3c).
        if (reserved.includes(slug)) return true;
        const row = await tx.categorySlug.findUnique({
          where: { locale_slug: { locale, slug } },
          select: { categoryId: true },
        });
        return row !== null && row.categoryId !== categoryId;
      };
      let slug: string;
      if (given !== undefined) {
        if (await taken(given)) throw slugTaken(locale);
        slug = given;
      } else {
        const base = slugify(name ?? '') || categoryId.slice(0, 8);
        const parentSlug = parentId
          ? (
              await tx.categorySlug.findUnique({
                where: { categoryId_locale: { categoryId: parentId, locale } },
              })
            )?.slug
          : undefined;
        const candidates = [base, ...(parentSlug ? [`${parentSlug}-${base}`] : [])];
        let found = await this.firstFree(candidates, taken);
        for (let n = 2; !found; n += 1) found = await this.firstFree([`${base}-${n}`], taken);
        slug = found;
      }
      await tx.categorySlug.upsert({
        where: { categoryId_locale: { categoryId, locale } },
        create: { categoryId, locale, slug },
        update: { slug },
      });
    }
  }

  private async firstFree(candidates: string[], taken: (slug: string) => Promise<boolean>) {
    for (const candidate of candidates) {
      const slug = candidate.slice(0, 120);
      if (!(await taken(slug))) return slug;
    }
    return undefined;
  }

  // --- Alanlar ----------------------------------------------------------------------------

  /** Kategoride geçerli alanlar (miras alınanlar işaretli), tüm dillerdeki metinleriyle. */
  async listAttributes(market: Market, categoryId: string) {
    const db = this.databases.db(market);
    const category = await this.activeCategory(db as unknown as Tx, categoryId);
    const effective = await this.effectiveDefs(db as unknown as Tx, category.path);
    const [text, counts] = await Promise.all([
      loadTranslations(
        db,
        'ATTRIBUTE',
        effective.map((a) => a.id),
      ),
      db.attributeOption.groupBy({
        by: ['attributeId'],
        where: { attributeId: { in: effective.map(optionsOwnerId) }, archivedAt: null },
        _count: { _all: true },
      }),
    ]);
    return effective.map((a) => ({
      id: a.id,
      key: a.key,
      type: a.type,
      required: a.required,
      filterable: a.filterable,
      dependsOn: a.dependsOn,
      min: a.minValue,
      max: a.maxValue,
      maxLength: a.maxLength,
      sortOrder: a.sortOrder,
      categoryId: a.categoryId,
      inherited: a.categoryId !== categoryId,
      names: text.get(a.id)?.get('name') ?? {},
      units: text.get(a.id)?.get('unit') ?? {},
      hints: text.get(a.id)?.get('hint') ?? {},
      optionCount: counts.find((c) => c.attributeId === optionsOwnerId(a))?._count._all ?? 0,
    }));
  }

  private async effectiveDefs(tx: Tx, path: string): Promise<AttributeDef[]> {
    const chain = pathIds(path);
    const defs = (await tx.attributeDefinition.findMany({
      where: { categoryId: { in: chain }, archivedAt: null },
    })) as AttributeDef[];
    return mergeAttributes(chain.map((id) => defs.filter((d) => d.categoryId === id)));
  }

  private checkAttributeRules(
    type: AttributeType,
    input: Pick<AttributeInput, 'dependsOn' | 'min' | 'max'>,
    effective: readonly AttributeDef[],
    selfKey: string,
  ) {
    if (typeof input.min === 'number' && typeof input.max === 'number' && input.min > input.max) {
      throw new AppException('catalog.errors.invalidRange', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'min', code: 'too_big' }],
      });
    }
    if (input.dependsOn) {
      const parent = effective.find((a) => a.key === input.dependsOn);
      if (
        (type !== 'SELECT' && type !== 'NUMBER') ||
        !parent ||
        parent.type !== 'SELECT' ||
        this.dependsOnKey(effective, parent, selfKey)
      ) {
        throw new AppException('catalog.errors.invalidDependsOn', HttpStatus.BAD_REQUEST, {
          fields: [{ field: 'dependsOn', code: 'invalid_value' }],
        });
      }
    }
  }

  /** Alan, verilen anahtarın kendisi mi ya da ona (dolaylı) bağlı mı? Bağlıysa döngü olurdu. */
  private dependsOnKey(effective: readonly AttributeDef[], from: AttributeDef, key: string) {
    const seen = new Set<string>();
    let current: AttributeDef | undefined = from;
    while (current && !seen.has(current.key)) {
      if (current.key === key) return true;
      seen.add(current.key);
      const next: string | null = current.dependsOn;
      current = next ? effective.find((a) => a.key === next) : undefined;
    }
    return false;
  }

  async createAttribute(
    market: Market,
    categoryId: string,
    input: AttributeInput,
    actor: AuthUser,
    meta: RequestMeta,
  ) {
    const db = this.databases.db(market);
    const id = randomUUID();
    await db.$transaction(async (tx) => {
      const category = await this.activeCategory(tx, categoryId);
      const existing = await tx.attributeDefinition.findUnique({
        where: { categoryId_key: { categoryId, key: input.key } },
      });
      // Arşivdeki anahtar yalnızca aynı tiple canlanır: eski ilan değerleri o tiple yazıldı.
      if (existing && (!existing.archivedAt || existing.type !== input.type)) throw keyTaken('key');
      this.checkAttributeRules(
        input.type,
        input,
        await this.effectiveDefs(tx, category.path),
        input.key,
      );
      const data = {
        type: input.type,
        required: input.required ?? false,
        filterable: input.filterable ?? false,
        dependsOn: input.dependsOn ?? null,
        minValue: input.min ?? null,
        maxValue: input.max ?? null,
        maxLength: input.type === 'TEXT' ? (input.maxLength ?? null) : null,
        sortOrder: input.sortOrder ?? 0,
        // Yeniden açılan alan kendi listesini tutar; ortak liste yalnızca tohumla kurulur.
        optionsFromId: null,
        archivedAt: null,
      };
      const attributeId = existing?.id ?? id;
      if (existing) await tx.attributeDefinition.update({ where: { id: existing.id }, data });
      else
        await tx.attributeDefinition.create({ data: { id, categoryId, key: input.key, ...data } });
      await this.writeAttributeText(tx, attributeId, input);
      await this.record(tx, market, AUDIT_ACTIONS.attributeCreated, actor, meta, attributeId, {
        categoryId,
        key: input.key,
      });
    });
    this.catalog.invalidate(market);
    return { id };
  }

  async updateAttribute(
    market: Market,
    id: string,
    input: AttributeUpdate,
    actor: AuthUser,
    meta: RequestMeta,
  ) {
    const db = this.databases.db(market);
    await db.$transaction(async (tx) => {
      const attribute = await this.activeAttribute(tx, id);
      const category = await this.activeCategory(tx, attribute.categoryId);
      const merged = {
        dependsOn: input.dependsOn !== undefined ? input.dependsOn : attribute.dependsOn,
        min: input.min !== undefined ? input.min : attribute.minValue,
        max: input.max !== undefined ? input.max : attribute.maxValue,
      };
      this.checkAttributeRules(
        attribute.type,
        merged,
        await this.effectiveDefs(tx, category.path),
        attribute.key,
      );
      await tx.attributeDefinition.update({
        where: { id },
        data: {
          ...(input.required !== undefined ? { required: input.required } : {}),
          ...(input.filterable !== undefined ? { filterable: input.filterable } : {}),
          ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
          ...(input.maxLength !== undefined && attribute.type === 'TEXT'
            ? { maxLength: input.maxLength }
            : {}),
          dependsOn: merged.dependsOn,
          minValue: merged.min,
          maxValue: merged.max,
        },
      });
      await this.writeAttributeText(tx, id, input);
      await this.record(tx, market, AUDIT_ACTIONS.attributeUpdated, actor, meta, id, {
        fields: Object.keys(input),
      });
    });
    this.catalog.invalidate(market);
  }

  async archiveAttribute(market: Market, id: string, actor: AuthUser, meta: RequestMeta) {
    const db = this.databases.db(market);
    await db.$transaction(async (tx) => {
      await this.activeAttribute(tx, id);
      const borrowers = await tx.attributeDefinition.count({
        where: { optionsFromId: id, archivedAt: null },
      });
      if (borrowers > 0) {
        throw new AppException('catalog.errors.sharedOptions', HttpStatus.CONFLICT, {
          values: { count: borrowers },
        });
      }
      await tx.attributeDefinition.update({ where: { id }, data: { archivedAt: new Date() } });
      await this.record(tx, market, AUDIT_ACTIONS.attributeArchived, actor, meta, id);
    });
    this.catalog.invalidate(market);
  }

  private async writeAttributeText(
    tx: Tx,
    id: string,
    input: {
      names?: LocalizedText | undefined;
      units?: LocalizedText | undefined;
      hints?: LocalizedText | undefined;
    },
  ) {
    if (input.names) await writeTranslations(tx, 'ATTRIBUTE', id, 'name', input.names);
    if (input.units) await writeTranslations(tx, 'ATTRIBUTE', id, 'unit', input.units);
    if (input.hints) await writeTranslations(tx, 'ATTRIBUTE', id, 'hint', input.hints);
  }

  private async activeAttribute(tx: Tx, id: string) {
    const attribute = UUID.test(id)
      ? await tx.attributeDefinition.findUnique({ where: { id } })
      : null;
    if (!attribute || attribute.archivedAt) throw attributeNotFound();
    return attribute;
  }

  // --- Seçenekler -------------------------------------------------------------------------

  /** Seçenek listesini tutan alan: ortak listede (SUV markası) otomobilin alanı. */
  private async optionsOwner(tx: Tx, attributeId: string) {
    const attribute = await this.activeAttribute(tx, attributeId);
    return attribute.optionsFromId ? this.activeAttribute(tx, attribute.optionsFromId) : attribute;
  }

  async listOptions(market: Market, attributeId: string, parentValue?: string) {
    const db = this.databases.db(market);
    const attribute = await this.optionsOwner(db as unknown as Tx, attributeId);
    const parentId = parentValue
      ? (await this.parentOption(db as unknown as Tx, attribute, parentValue)).id
      : undefined;
    const rows = await db.attributeOption.findMany({
      where: {
        attributeId: attribute.id,
        archivedAt: null,
        ...(parentId ? { parentOptionId: parentId } : {}),
      },
      orderBy: [{ sortOrder: 'asc' }, { value: 'asc' }],
      take: MAX_IMPORT_ROWS,
    });
    const labels = await loadTranslations(
      db,
      'OPTION',
      rows.map((r) => r.id),
    );
    return rows.map((row) => ({
      id: row.id,
      value: row.value,
      parentOptionId: row.parentOptionId,
      sortOrder: row.sortOrder,
      labels: labels.get(row.id)?.get('name') ?? {},
      descriptions: labels.get(row.id)?.get('description') ?? {},
      imageUrl: catalogImageUrls(this.storage, row.imageKey).imageUrl,
    }));
  }

  /** Bağımlı alanın üst alanındaki seçenek (değerden). */
  private async parentOption(
    tx: Tx,
    attribute: { categoryId: string; dependsOn: string | null },
    parentValue: string,
  ) {
    const category = await this.activeCategory(tx, attribute.categoryId);
    const parentDef = (await this.effectiveDefs(tx, category.path)).find(
      (a) => a.key === attribute.dependsOn,
    );
    const option = parentDef
      ? await tx.attributeOption.findUnique({
          where: {
            attributeId_value: { attributeId: optionsOwnerId(parentDef), value: parentValue },
          },
        })
      : null;
    if (!option || option.archivedAt) {
      throw new AppException('catalog.errors.parentOptionRequired', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'parentValue', code: 'invalid_value' }],
      });
    }
    return option;
  }

  private async upsertOption(
    tx: Tx,
    attribute: { id: string; categoryId: string; type: string; dependsOn: string | null },
    input: OptionInput,
  ): Promise<'created' | 'updated'> {
    if (attribute.type !== 'SELECT' && attribute.type !== 'MULTISELECT') {
      throw new AppException('catalog.errors.optionsNotAllowed', HttpStatus.BAD_REQUEST);
    }
    let parentOptionId: string | null = null;
    if (attribute.dependsOn) {
      if (!input.parentValue) {
        throw new AppException('catalog.errors.parentOptionRequired', HttpStatus.BAD_REQUEST, {
          fields: [{ field: 'parentValue', code: 'invalid_type' }],
        });
      }
      parentOptionId = (await this.parentOption(tx, attribute, input.parentValue)).id;
    }
    const existing = await tx.attributeOption.findUnique({
      where: { attributeId_value: { attributeId: attribute.id, value: input.value } },
    });
    const id = existing?.id ?? randomUUID();
    const data = { parentOptionId, sortOrder: input.sortOrder ?? 0, archivedAt: null };
    if (existing) await tx.attributeOption.update({ where: { id }, data });
    else
      await tx.attributeOption.create({
        data: { id, attributeId: attribute.id, value: input.value, addedAt: new Date(), ...data },
      });
    await writeTranslations(tx, 'OPTION', id, 'name', input.labels);
    return existing ? 'updated' : 'created';
  }

  async createOption(
    market: Market,
    attributeId: string,
    input: OptionInput,
    actor: AuthUser,
    meta: RequestMeta,
  ) {
    const db = this.databases.db(market);
    await db.$transaction(async (tx) => {
      const attribute = await this.optionsOwner(tx, attributeId);
      const existing = await tx.attributeOption.findUnique({
        where: { attributeId_value: { attributeId: attribute.id, value: input.value } },
      });
      if (existing && !existing.archivedAt) throw keyTaken('value');
      await this.upsertOption(tx, attribute, input);
      await this.record(tx, market, AUDIT_ACTIONS.optionsChanged, actor, meta, attributeId, {
        created: 1,
      });
    });
    this.catalog.invalidate(market);
  }

  async updateOption(
    market: Market,
    id: string,
    input: {
      labels?: LocalizedText | undefined;
      descriptions?: LocalizedText | undefined;
      sortOrder?: number | undefined;
      archived?: boolean | undefined;
    },
    actor: AuthUser,
    meta: RequestMeta,
  ) {
    const db = this.databases.db(market);
    await db.$transaction(async (tx) => {
      const option = UUID.test(id) ? await tx.attributeOption.findUnique({ where: { id } }) : null;
      if (!option) throw optionNotFound();
      await tx.attributeOption.update({
        where: { id },
        data: {
          ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
          ...(input.archived !== undefined
            ? { archivedAt: input.archived ? new Date() : null }
            : {}),
        },
      });
      if (input.labels) await writeTranslations(tx, 'OPTION', id, 'name', input.labels);
      if (input.descriptions) {
        await writeTranslations(tx, 'OPTION', id, 'description', input.descriptions);
      }
      await this.record(tx, market, AUDIT_ACTIONS.optionsChanged, actor, meta, option.attributeId, {
        updated: 1,
      });
    });
    this.catalog.invalidate(market);
  }

  /**
   * CSV ile toplu seçenek: başlık `value,parent,tr,bg,en`. Var olan değer güncellenir (arşivliyse
   * canlanır), olmayan eklenir; sıra satır sırasıdır. Tümü tek işlemde.
   */
  async importOptions(
    market: Market,
    attributeId: string,
    csv: string,
    actor: AuthUser,
    meta: RequestMeta,
  ) {
    let rows: string[][];
    try {
      rows = parseCsv(csv);
    } catch (error) {
      throw new AppException('catalog.errors.invalidCsv', HttpStatus.BAD_REQUEST, {
        values: { line: error instanceof CsvError ? error.line : 1 },
      });
    }
    const [header, ...data] = rows;
    if (!header || header.map((h) => h.trim().toLowerCase()).join(',') !== CSV_HEADER.join(',')) {
      throw new AppException('catalog.errors.invalidCsv', HttpStatus.BAD_REQUEST, {
        values: { line: 1 },
      });
    }
    if (data.length > MAX_IMPORT_ROWS) {
      throw new AppException('catalog.errors.tooManyRows', HttpStatus.BAD_REQUEST, {
        values: { max: MAX_IMPORT_ROWS },
      });
    }
    const parsed = data.map((cells, index) => {
      const [value, parent, tr, bg, en] = cells.map((c) => c.trim());
      if (
        cells.length !== CSV_HEADER.length ||
        !value ||
        !/^[a-z0-9][a-z0-9-]{0,99}$/.test(value) ||
        !tr ||
        !bg ||
        !en ||
        [tr, bg, en].some((label) => label.length > 300)
      ) {
        throw new AppException('catalog.errors.invalidCsv', HttpStatus.BAD_REQUEST, {
          values: { line: index + 2 },
        });
      }
      return {
        value,
        ...(parent ? { parentValue: parent } : {}),
        labels: { tr, bg, en },
        sortOrder: index,
      } satisfies OptionInput;
    });

    const db = this.databases.db(market);
    const result = { created: 0, updated: 0 };
    await db.$transaction(
      async (tx) => {
        const attribute = await this.optionsOwner(tx, attributeId);
        for (const option of parsed) result[await this.upsertOption(tx, attribute, option)] += 1;
        await this.record(
          tx,
          market,
          AUDIT_ACTIONS.optionsChanged,
          actor,
          meta,
          attributeId,
          result,
        );
      },
      { timeout: 60_000 },
    );
    this.catalog.invalidate(market);
    return result;
  }

  // --- Markete kopyalama ------------------------------------------------------------------

  /**
   * Kategoriyi alt ağacı, alanları, seçenekleri ve çevirileriyle başka markete aynı kimliklerle
   * kopyalar (varsa günceller). Hedefteki görünürlük (`enabled`) korunur; yeni kategoriler
   * kaynaktaki gibi gelir.
   */
  async syncToMarket(
    source: Market,
    categoryId: string,
    target: Market,
    actor: AuthUser,
    meta: RequestMeta,
  ) {
    if (source === target) {
      throw new AppException('catalog.errors.sameMarket', HttpStatus.BAD_REQUEST);
    }
    // Kaynak market StaffGuard'da denetlendi; hedef market de personelin yetkisinde olmalı.
    const staff = await this.databases.db(actor.market).user.findUnique({
      where: { id: actor.userId },
      select: { staffMarkets: true },
    });
    if (!staff?.staffMarkets.includes(target)) {
      throw new AppException('staff.errors.marketForbidden', HttpStatus.FORBIDDEN);
    }
    const from = this.databases.db(source);
    const root = await this.activeCategory(from as unknown as Tx, categoryId);
    const categories = await from.category.findMany({
      where: { path: { startsWith: root.path } },
      orderBy: { depth: 'asc' },
    });
    const ids = categories.map((c) => c.id);
    const [slugs, attributes] = await Promise.all([
      from.categorySlug.findMany({ where: { categoryId: { in: ids } } }),
      from.attributeDefinition.findMany({ where: { categoryId: { in: ids } } }),
    ]);
    const options = await from.attributeOption.findMany({
      where: { attributeId: { in: attributes.map((a) => a.id) } },
    });
    const translations: Translation[] = [];
    for (const [entity, entityIds] of [
      ['CATEGORY', ids],
      ['ATTRIBUTE', attributes.map((a) => a.id)],
      ['OPTION', options.map((o) => o.id)],
    ] as const) {
      for (const batch of batches(entityIds)) {
        translations.push(
          ...(await from.translation.findMany({ where: { entity, entityId: { in: batch } } })),
        );
      }
    }

    const to = this.databases.db(target);
    await to.$transaction(
      async (tx) => {
        const targetParent = root.parentId
          ? await tx.category.findUnique({ where: { id: root.parentId } })
          : null;
        if (root.parentId && (!targetParent || targetParent.archivedAt)) {
          throw new AppException('catalog.errors.parentMissingInTarget', HttpStatus.CONFLICT);
        }
        const prefix = targetParent?.path ?? '/';
        const sourcePrefix = root.path.slice(0, root.path.length - root.id.length - 1);
        const depthDelta = (targetParent?.depth ?? -1) + 1 - root.depth;

        for (const category of categories) {
          const byKey = await tx.category.findUnique({ where: { key: category.key } });
          if (byKey && byKey.id !== category.id) throw keyTaken('key');
          const data = {
            key: category.key,
            parentId: category.parentId,
            path: prefix + category.path.slice(sourcePrefix.length),
            depth: category.depth + depthDelta,
            listingType: category.listingType,
            icon: category.icon,
            imageKey: category.imageKey ?? byKey?.imageKey ?? null,
            sortOrder: category.sortOrder,
            archivedAt: category.archivedAt,
          };
          await tx.category.upsert({
            where: { id: category.id },
            create: { id: category.id, enabled: category.enabled, ...data },
            update: data,
          });
        }
        for (const slug of slugs) {
          const owner = await tx.categorySlug.findUnique({
            where: { locale_slug: { locale: slug.locale, slug: slug.slug } },
          });
          if (owner && owner.categoryId !== slug.categoryId) throw slugTaken(slug.locale);
          await tx.categorySlug.upsert({
            where: { categoryId_locale: { categoryId: slug.categoryId, locale: slug.locale } },
            create: slug,
            update: { slug: slug.slug },
          });
        }
        // Ortak listenin sahibi önce yazılır; kopyalanan ağacın dışındaysa hedefte olmalıdır.
        const owners = attributes.filter((a) => !a.optionsFromId);
        const copied = new Set(owners.map((a) => a.id));
        const outside = [
          ...new Set(attributes.flatMap((a) => (a.optionsFromId ? [a.optionsFromId] : []))),
        ].filter((id) => !copied.has(id));
        const present = await tx.attributeDefinition.count({ where: { id: { in: outside } } });
        if (present < outside.length) {
          throw new AppException('catalog.errors.parentMissingInTarget', HttpStatus.CONFLICT);
        }
        for (const attribute of [...owners, ...attributes.filter((a) => a.optionsFromId)]) {
          const sameKey = await tx.attributeDefinition.findUnique({
            where: { categoryId_key: { categoryId: attribute.categoryId, key: attribute.key } },
          });
          if (sameKey && sameKey.id !== attribute.id) throw keyTaken('key');
          const { id, createdAt: _c, updatedAt: _u, ...data } = attribute;
          await tx.attributeDefinition.upsert({ where: { id }, create: attribute, update: data });
        }
        const optionIds = await this.syncOptions(tx, options);
        await this.syncTranslations(
          tx,
          translations.map((t) =>
            t.entity === 'OPTION' ? { ...t, entityId: optionIds.get(t.entityId) ?? t.entityId } : t,
          ),
        );
        await this.record(tx, target, AUDIT_ACTIONS.catalogSynced, actor, meta, categoryId, {
          source,
          categories: categories.length,
          attributes: attributes.length,
          options: options.length,
        });
      },
      { timeout: 120_000 },
    );
    this.catalog.invalidate(target);
    return {
      categories: categories.length,
      attributes: attributes.length,
      options: options.length,
    };
  }

  /**
   * Hedefteki seçenekler: eksikler topluca, yalnızca değişenler tek tek yazılır. Panelden eklenen
   * seçeneğin kimliği marketlerde farklı olabilir; o zaman alan ve değer eşleşir, hedefin kimliği
   * kalır. Kaynaktaki kimlikten hedeftekine eşlemeyi döner.
   */
  private async syncOptions(
    tx: Tx,
    options: readonly AttributeOption[],
  ): Promise<ReadonlyMap<string, string>> {
    const valueKey = (o: AttributeOption) => `${o.attributeId}|${o.value}`;
    const byId = new Map<string, AttributeOption>();
    const byValue = new Map<string, AttributeOption>();
    for (const batch of batches([...new Set(options.map((o) => o.attributeId))])) {
      for (const row of await tx.attributeOption.findMany({
        where: { attributeId: { in: batch } },
      })) {
        byId.set(row.id, row);
        byValue.set(valueKey(row), row);
      }
    }
    const currentOf = (o: AttributeOption) => byId.get(o.id) ?? byValue.get(valueKey(o));
    const ids = new Map(options.map((o) => [o.id, currentOf(o)?.id ?? o.id]));
    const parentOf = (o: AttributeOption) =>
      o.parentOptionId && (ids.get(o.parentOptionId) ?? o.parentOptionId);
    const missing = options.filter((o) => !currentOf(o));
    for (const batch of batches(missing)) {
      await tx.attributeOption.createMany({
        data: batch.map((o) => ({ ...o, parentOptionId: parentOf(o) })),
      });
    }
    for (const option of options) {
      const now = currentOf(option);
      if (!now) continue;
      const { id: _id, ...source } = option;
      const data = {
        ...source,
        parentOptionId: parentOf(option),
        // Afiş yalnızca hedefte yüklüyse silinmez.
        imageKey: option.imageKey ?? now.imageKey,
      };
      const same =
        now.value === data.value &&
        now.parentOptionId === data.parentOptionId &&
        now.sortOrder === data.sortOrder &&
        now.imageKey === data.imageKey &&
        now.archivedAt?.getTime() === data.archivedAt?.getTime();
      if (!same) await tx.attributeOption.update({ where: { id: now.id }, data });
    }
    return ids;
  }

  private async syncTranslations(tx: Tx, translations: readonly Translation[]) {
    const keyOf = (t: Pick<Translation, 'entity' | 'entityId' | 'locale' | 'field'>) =>
      [t.entity, t.entityId, t.locale, t.field].join('|');
    const current = new Map<string, string>();
    for (const batch of batches(translations)) {
      const rows = await tx.translation.findMany({
        where: { entityId: { in: [...new Set(batch.map((t) => t.entityId))] } },
      });
      for (const row of rows) current.set(keyOf(row), row.value);
    }
    const missing = translations.filter((t) => !current.has(keyOf(t)));
    for (const batch of batches(missing)) {
      await tx.translation.createMany({ data: batch.map(({ id: _id, ...text }) => text) });
    }
    for (const { id: _id, value, ...key } of translations) {
      const now = current.get(keyOf(key));
      if (now === undefined || now === value) continue;
      await tx.translation.update({
        where: { entity_entityId_locale_field: key },
        data: { value },
      });
    }
  }

  private async record(
    tx: Tx,
    market: Market,
    action: AuditAction,
    actor: AuthUser | null,
    meta: RequestMeta | null,
    targetId: string,
    metadata?: Record<string, unknown>,
  ) {
    // Personelin kaydı kendi marketinde; başka markette işlem yaptıysa o da yazılır.
    const details = {
      ...metadata,
      ...(actor && actor.market !== market ? { actorMarket: actor.market } : {}),
    };
    await this.audit.record(tx, market, {
      action,
      ...(actor ? { actorId: actor.userId } : {}),
      targetId,
      ...(meta ? { meta } : {}),
      ...(Object.keys(details).length > 0 ? { metadata: details as Prisma.InputJsonObject } : {}),
    });
  }
}
