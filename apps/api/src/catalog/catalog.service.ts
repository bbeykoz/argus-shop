import {
  getMarketConfig,
  isStoreOnlyCategoryKey,
  resolveDepartments,
  type DepartmentId,
} from '@argus/config';
import type { ListingType, Locale, Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import { DatabaseRouter } from '../infra/database-router.js';
import {
  mergeAttributes,
  optionsOwnerId,
  validateAttributes,
  type AttributeDef,
  type OptionRef,
  type ValidationResult,
} from './attribute-schema.js';
import { loadTranslations, pick } from './translations.js';

const CACHE_TTL_MS = 60_000;

export type { ListingType } from '@argus/types';
type AttributeValueOut = string | number | boolean | string[];

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

interface CategoryRow {
  readonly id: string;
  readonly key: string;
  readonly parentId: string | null;
  readonly path: string;
  readonly depth: number;
  readonly listingType: string;
  readonly icon: string | null;
  readonly sortOrder: number;
}

export interface CategoryNode {
  readonly id: string;
  readonly key: string;
  readonly name: string;
  readonly slug: string;
  readonly listingType: string;
  readonly icon: string | null;
  readonly children: CategoryNode[];
}

export interface PublicAttribute {
  readonly key: string;
  readonly type: AttributeDef['type'];
  readonly name: string;
  readonly unit: string | null;
  readonly hint: string | null;
  readonly required: boolean;
  readonly filterable: boolean;
  readonly dependsOn: string | null;
  readonly min: number | null;
  readonly max: number | null;
  readonly maxLength: number | null;
  /** Bağımlı alanlarda boş: seçenekler üst seçime göre ayrıca istenir. */
  readonly options: readonly { readonly value: string; readonly label: string }[];
}

/** Arama ekranında süzgeci olan alan (ADR-0020). */
export interface FacetAttributeView {
  readonly key: string;
  readonly type: AttributeDef['type'];
  readonly name: string;
  readonly unit: string | null;
  readonly dependsOn: string | null;
}

export interface FacetSchema {
  readonly attributes: readonly FacetAttributeView[];
  /** Sayımda dönen seçenek değerlerinin etiketleri: alan → değer → etiket. */
  labels(wanted: ReadonlyMap<string, readonly string[]>): Promise<Map<string, Map<string, string>>>;
}

/** Süzgeci ve sayımı olan alan tipleri. */
const FACET_TYPES: readonly string[] = ['SELECT', 'MULTISELECT', 'BOOLEAN', 'NUMBER'];

/** Bir kategoride geçerli şema: doğrulama ve form için (ADR-0011). */
export interface EffectiveSchema {
  readonly categoryId: string;
  readonly listingType: string;
  readonly attributes: readonly AttributeDef[];
  readonly options: ReadonlyMap<string, readonly OptionRef[]>;
}

/** Dile göre kökten yol: her düzeyin adres parçası; bir düzeyin parçası eksikse o dil yok. */
function chainPaths(
  chain: readonly string[],
  slugs: readonly { categoryId: string; locale: string; slug: string }[],
): Partial<Record<Locale, string[]>> {
  const result: Partial<Record<Locale, string[]>> = {};
  for (const locale of new Set(slugs.map((s) => s.locale)) as Set<Locale>) {
    const path = chain.map(
      (id) => slugs.find((s) => s.categoryId === id && s.locale === locale)?.slug,
    );
    if (path.every((slug) => slug !== undefined)) result[locale] = path as string[];
  }
  return result;
}

const notFound = () => new AppException('catalog.errors.categoryNotFound', HttpStatus.NOT_FOUND);

/**
 * Kategori ağacı ve alan şemaları (okuma). Ağaç market başına kısa süre bellekte tutulur;
 * yönetim değişikliğinde bu süreçteki önbellek hemen, diğer süreçlerde en geç 60 sn'de yenilenir.
 */
@Injectable()
export class CatalogService {
  private readonly visibleCache = new Map<Market, { at: number; rows: CategoryRow[] }>();
  /** Seçenek listeleri, listeyi tutan alana göre: araç listesi her aramada yeniden okunmasın. */
  private readonly optionCache = new Map<
    Market,
    { at: number; lists: Map<string, readonly OptionRef[]> }
  >();

  constructor(private readonly databases: DatabaseRouter) {}

  invalidate(market: Market): void {
    this.visibleCache.delete(market);
    this.optionCache.delete(market);
  }

  /** Görünür kategoriler: arşivlenmemiş, etkin ve tüm üstleri de etkin. */
  private async visible(market: Market): Promise<CategoryRow[]> {
    const cached = this.visibleCache.get(market);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.rows;
    const rows = await this.databases.db(market).category.findMany({
      where: { archivedAt: null, enabled: true },
      select: {
        id: true,
        key: true,
        parentId: true,
        path: true,
        depth: true,
        listingType: true,
        icon: true,
        sortOrder: true,
      },
      orderBy: [{ depth: 'asc' }, { sortOrder: 'asc' }],
    });
    const included = new Set<string>();
    const result: CategoryRow[] = [];
    for (const row of rows) {
      if (row.parentId === null || included.has(row.parentId)) {
        included.add(row.id);
        result.push(row);
      }
    }
    this.visibleCache.set(market, { at: Date.now(), rows: result });
    return result;
  }

  private fallbacks(market: Market, locale: Locale): Locale[] {
    return [...new Set<Locale>([locale, getMarketConfig(market).defaultLocale, 'tr'])];
  }

  private async slugs(market: Market, ids: readonly string[], locale: Locale) {
    const rows = await this.databases.db(market).categorySlug.findMany({
      where: { categoryId: { in: [...ids] }, locale },
      select: { categoryId: true, slug: true },
    });
    return new Map(rows.map((row) => [row.categoryId, row.slug]));
  }

  async tree(market: Market, locale: Locale): Promise<CategoryNode[]> {
    const rows = await this.visible(market);
    const ids = rows.map((row) => row.id);
    const db = this.databases.db(market);
    const [names, slugs] = await Promise.all([
      loadTranslations(db, 'CATEGORY', ids, this.fallbacks(market, locale)),
      this.slugs(market, ids, locale),
    ]);
    const locales = this.fallbacks(market, locale);
    const nodes = new Map<string, CategoryNode>();
    const roots: CategoryNode[] = [];
    for (const row of rows) {
      const node: CategoryNode = {
        id: row.id,
        key: row.key,
        name: pick(names, row.id, 'name', locales, row.key) ?? row.key,
        slug: slugs.get(row.id) ?? row.id,
        listingType: row.listingType,
        icon: row.icon,
        children: [],
      };
      nodes.set(row.id, node);
      const parent = row.parentId ? nodes.get(row.parentId) : undefined;
      if (parent) parent.children.push(node);
      else roots.push(node);
    }
    return roots;
  }

  /**
   * Adres parçasından kategori: ad, üst kategoriler (breadcrumb), alt kategoriler, diğer
   * dillerdeki adres parçası (`slugs`) ve kökten tam yol (`paths`, sayfa adresi ve hreflang).
   */
  async bySlug(market: Market, locale: Locale, slug: string) {
    const db = this.databases.db(market);
    const match = await db.categorySlug.findUnique({
      where: { locale_slug: { locale, slug } },
      select: { categoryId: true },
    });
    const rows = await this.visible(market);
    const row = match ? rows.find((r) => r.id === match.categoryId) : undefined;
    if (!row) throw notFound();

    const ancestorIds = row.path.split('/').filter(Boolean);
    const childRows = rows.filter((r) => r.parentId === row.id);
    const ids = [...ancestorIds, ...childRows.map((r) => r.id)];
    const locales = this.fallbacks(market, locale);
    const [names, slugs, allSlugs] = await Promise.all([
      loadTranslations(db, 'CATEGORY', ids, locales),
      this.slugs(market, ids, locale),
      db.categorySlug.findMany({
        where: { categoryId: { in: ancestorIds } },
        select: { categoryId: true, locale: true, slug: true },
      }),
    ]);
    const view = (id: string, key: string) => ({
      id,
      key,
      name: pick(names, id, 'name', locales, key) ?? key,
      slug: slugs.get(id) ?? id,
    });
    const keyOf = (id: string) => rows.find((r) => r.id === id)?.key ?? id;
    return {
      ...view(row.id, row.key),
      listingType: row.listingType,
      icon: row.icon,
      breadcrumb: ancestorIds.map((id) => view(id, keyOf(id))),
      children: childRows.map((child) => view(child.id, child.key)),
      slugs: Object.fromEntries(
        allSlugs.filter((s) => s.categoryId === row.id).map((s) => [s.locale, s.slug]),
      ),
      paths: chainPaths(ancestorIds, allSlugs),
    };
  }

  /** Site haritası: görünür her kategorinin dillere göre kökten adres yolu (Faz 3d). */
  async sitemap(
    market: Market,
  ): Promise<{ id: string; key: string; paths: Partial<Record<Locale, string[]>> }[]> {
    const rows = await this.visible(market);
    const slugs = await this.databases.db(market).categorySlug.findMany({
      where: { categoryId: { in: rows.map((r) => r.id) } },
      select: { categoryId: true, locale: true, slug: true },
    });
    return rows.map((row) => ({
      id: row.id,
      key: row.key,
      paths: chainPaths(row.path.split('/').filter(Boolean), slugs),
    }));
  }

  /** Kategoride geçerli alanlar ve seçenekleri; doğrulamanın kaynağı. */
  async effectiveSchema(market: Market, categoryId: string): Promise<EffectiveSchema> {
    if (!UUID.test(categoryId)) throw notFound();
    const row = (await this.visible(market)).find((r) => r.id === categoryId);
    if (!row) throw notFound();
    const chain = row.path.split('/').filter(Boolean);
    const db = this.databases.db(market);
    const defs = await db.attributeDefinition.findMany({
      where: { categoryId: { in: chain }, archivedAt: null },
    });
    const levels = chain.map((id) => defs.filter((d) => d.categoryId === id) as AttributeDef[]);
    const attributes = mergeAttributes(levels);
    const selectable = attributes.filter((a) => a.type === 'SELECT' || a.type === 'MULTISELECT');
    const lists = await this.optionLists(market, selectable.map(optionsOwnerId));
    const options = new Map(selectable.map((a) => [a.id, lists.get(optionsOwnerId(a)) ?? []]));
    return { categoryId, listingType: row.listingType, attributes, options };
  }

  /** Alanların etkin seçenekleri; ortak listeler tek kez okunur. */
  private async optionLists(
    market: Market,
    owners: readonly string[],
  ): Promise<ReadonlyMap<string, readonly OptionRef[]>> {
    let cached = this.optionCache.get(market);
    if (!cached || Date.now() - cached.at >= CACHE_TTL_MS) {
      cached = { at: Date.now(), lists: new Map() };
      this.optionCache.set(market, cached);
    }
    const { lists } = cached;
    const wanted = [...new Set(owners)].filter((id) => !lists.has(id));
    if (wanted.length === 0) return lists;
    const rows = await this.databases.db(market).attributeOption.findMany({
      where: { attributeId: { in: wanted }, archivedAt: null },
      select: { id: true, attributeId: true, value: true, parentOptionId: true },
      orderBy: [{ sortOrder: 'asc' }, { value: 'asc' }],
    });
    const read = new Map<string, OptionRef[]>(wanted.map((id) => [id, []]));
    for (const row of rows) read.get(row.attributeId)!.push(row);
    for (const [id, list] of read) lists.set(id, list);
    return lists;
  }

  /** İlan değerlerini kategorinin şemasıyla doğrular (Faz 2b ilanlar bunu kullanır). */
  async validate(
    market: Market,
    categoryId: string,
    input: unknown,
    options: { readonly partial?: boolean } = {},
  ): Promise<ValidationResult> {
    const schema = await this.effectiveSchema(market, categoryId);
    return validateAttributes(schema.attributes, schema.options, input, options);
  }

  /** İlan formu için şema: dile göre adlar, birimler ve seçenek etiketleri. */
  async publicSchema(market: Market, locale: Locale, categoryId: string) {
    const schema = await this.effectiveSchema(market, categoryId);
    const db = this.databases.db(market);
    const locales = this.fallbacks(market, locale);
    const independent = schema.attributes.filter((a) => a.dependsOn === null);
    const optionIds = independent.flatMap((a) => (schema.options.get(a.id) ?? []).map((o) => o.id));
    const [attributeText, optionText] = await Promise.all([
      loadTranslations(
        db,
        'ATTRIBUTE',
        schema.attributes.map((a) => a.id),
        locales,
      ),
      loadTranslations(db, 'OPTION', optionIds, locales),
    ]);
    const attributes: PublicAttribute[] = schema.attributes.map((a) => ({
      key: a.key,
      type: a.type,
      name: pick(attributeText, a.id, 'name', locales, a.key) ?? a.key,
      unit: pick(attributeText, a.id, 'unit', locales),
      hint: pick(attributeText, a.id, 'hint', locales),
      required: a.required,
      filterable: a.filterable,
      dependsOn: a.dependsOn,
      min: a.minValue,
      max: a.maxValue,
      maxLength: a.maxLength,
      options:
        a.dependsOn === null
          ? (schema.options.get(a.id) ?? []).map((o) => ({
              value: o.value,
              label: pick(optionText, o.id, 'name', locales, o.value) ?? o.value,
            }))
          : [],
    }));
    return { categoryId, listingType: schema.listingType, attributes };
  }

  /** Kategori adları (liste ekranları için), istenen dilde. */
  async categoryNames(market: Market, locale: Locale, ids: readonly string[]) {
    const unique = [...new Set(ids)];
    const locales = this.fallbacks(market, locale);
    const names = await loadTranslations(this.databases.db(market), 'CATEGORY', unique, locales);
    return new Map(unique.map((id) => [id, pick(names, id, 'name', locales)]));
  }

  /** Görünür kategori ve bütün görünür alt kategorileri (kategori sayfası listesi); yoksa null. */
  async subtree(market: Market, categoryId: string): Promise<string[] | null> {
    if (!UUID.test(categoryId)) return null;
    const rows = await this.visible(market);
    const row = rows.find((r) => r.id === categoryId);
    if (!row) return null;
    return rows.filter((r) => r.path.startsWith(row.path)).map((r) => r.id);
  }

  /**
   * Kategorinin kendisi, üst kategorisi ve köke kadar öbür üstleri: her biri görünür alt
   * kategorileriyle, dardan genişe (benzer ilanlar). Gizli kategoride yalnızca kendisi.
   */
  async branches(market: Market, categoryId: string): Promise<string[][]> {
    const rows = await this.visible(market);
    const row = rows.find((r) => r.id === categoryId);
    if (!row) return [[categoryId]];
    return row.path
      .split('/')
      .filter(Boolean)
      .reverse()
      .flatMap((id) => rows.find((r) => r.id === id) ?? [])
      .map((above) => rows.filter((r) => r.path.startsWith(above.path)).map((r) => r.id));
  }

  /** Kategori kimliğinden anahtar (görünür kategoriler); bilinmeyen kimlik yok sayılır. */
  async keysById(market: Market, ids: readonly string[]): Promise<Map<string, string>> {
    const wanted = new Set(ids);
    const rows = await this.visible(market);
    return new Map(rows.filter((r) => wanted.has(r.id)).map((r) => [r.id, r.key]));
  }

  /**
   * Yalnızca etkin mağazaların ilan verdiği kategori mi (ADR-0102). Kategorinin ağaçtaki yerine
   * bakılır: panelden başka anahtarla eklenen ya da taşınan alt kategori de sayılır. Markette
   * kapalı kategori için de cevap verir.
   */
  async isStoreOnly(market: Market, categoryId: string): Promise<boolean> {
    const db = this.databases.db(market);
    const row = await db.category.findUnique({
      where: { id: categoryId },
      select: { path: true },
    });
    if (!row) return false;
    const chain = await db.category.findMany({
      where: { id: { in: row.path.split('/').filter(Boolean) } },
      select: { key: true },
    });
    return chain.some((node) => isStoreOnlyCategoryKey(node.key));
  }

  /**
   * Seçenek etiketleri, kategoriden bağımsız (ürün kartı, giydirme c): alan anahtarı → değer →
   * etiket. Aynı anahtar ve değer birden çok kategoride varsa ilki alınır.
   */
  async optionLabels(
    market: Market,
    locale: Locale,
    wanted: ReadonlyMap<string, readonly string[]>,
  ): Promise<Map<string, Map<string, string>>> {
    const result = new Map<string, Map<string, string>>();
    const values = [...new Set([...wanted.values()].flat())];
    if (values.length === 0) return result;
    const db = this.databases.db(market);
    const options = await db.attributeOption.findMany({
      where: { value: { in: values }, attribute: { key: { in: [...wanted.keys()] } } },
      select: { id: true, value: true, attribute: { select: { key: true } } },
      orderBy: { id: 'asc' },
    });
    const locales = this.fallbacks(market, locale);
    const names = await loadTranslations(
      db,
      'OPTION',
      options.map((o) => o.id),
      locales,
    );
    for (const option of options) {
      const key = option.attribute.key;
      if (!wanted.get(key)?.includes(option.value)) continue;
      const byValue = result.get(key) ?? new Map<string, string>();
      if (!byValue.has(option.value)) {
        byValue.set(
          option.value,
          pick(names, option.id, 'name', locales, option.value) ?? option.value,
        );
      }
      result.set(key, byValue);
    }
    return result;
  }

  /** Anahtarlarıyla verilen kategorilerin kimlikleri (markette görünmeyen atlanır). */
  async idsByKeys(market: Market, keys: readonly string[]): Promise<string[]> {
    return (await this.visible(market)).filter((r) => keys.includes(r.key)).map((r) => r.id);
  }

  /** Kökten yaprağa kategori anahtarları (ücret istisnaları, ADR-0030). Bilinmeyen kategoride boş. */
  async categoryKeys(market: Market, categoryId: string): Promise<string[]> {
    const rows = await this.visible(market);
    const row = rows.find((r) => r.id === categoryId);
    if (!row) return [];
    return row.path
      .split('/')
      .filter(Boolean)
      .map((id) => rows.find((r) => r.id === id)?.key ?? id);
  }

  /** İlan için kategori bilgisi: görünür mü, yaprak mı, ilan tipi ve kökten yaprağa yol. */
  async listingCategory(market: Market, locale: Locale, categoryId: string) {
    if (!UUID.test(categoryId)) throw notFound();
    const rows = await this.visible(market);
    const row = rows.find((r) => r.id === categoryId);
    if (!row) throw notFound();
    const ids = row.path.split('/').filter(Boolean);
    const locales = this.fallbacks(market, locale);
    const db = this.databases.db(market);
    const [names, slugs] = await Promise.all([
      loadTranslations(db, 'CATEGORY', ids, locales),
      this.slugs(market, ids, locale),
    ]);
    const keyOf = (id: string) => rows.find((r) => r.id === id)?.key ?? id;
    return {
      id: row.id,
      listingType: row.listingType as ListingType,
      leaf: !rows.some((r) => r.parentId === row.id),
      path: ids.map((id) => ({
        id,
        key: keyOf(id),
        name: pick(names, id, 'name', locales, keyOf(id)) ?? keyOf(id),
        slug: slugs.get(id) ?? id,
      })),
    };
  }

  /** İlan sayfası için alan değerleri: dile göre ad, birim ve seçenek etiketi (şema sırasıyla). */
  async displayAttributes(
    market: Market,
    locale: Locale,
    categoryId: string,
    values: Readonly<Record<string, unknown>>,
  ) {
    const schema = await this.effectiveSchema(market, categoryId);
    const locales = this.fallbacks(market, locale);
    const present = schema.attributes.filter((a) => values[a.key] !== undefined);
    const chosen = new Map<string, OptionRef>();
    for (const a of present) {
      const picked = ([] as unknown[]).concat(values[a.key]);
      for (const option of schema.options.get(a.id) ?? []) {
        // Çoklu seçimde seçilmeyenler de gösterilir (donanım ızgarası, giydirme b2).
        if (a.type === 'MULTISELECT' || picked.includes(option.value)) {
          chosen.set(option.id, option);
        }
      }
    }
    const db = this.databases.db(market);
    const [attributeText, optionText] = await Promise.all([
      loadTranslations(
        db,
        'ATTRIBUTE',
        present.map((a) => a.id),
        locales,
      ),
      loadTranslations(db, 'OPTION', [...chosen.keys()], locales),
    ]);
    const label = (attributeId: string, value: string) => {
      const option = (schema.options.get(attributeId) ?? []).find((o) => o.value === value);
      return option ? (pick(optionText, option.id, 'name', locales, value) ?? value) : value;
    };
    return present.map((a) => {
      const value = values[a.key] as AttributeValueOut;
      const text =
        a.type === 'SELECT'
          ? label(a.id, String(value))
          : a.type === 'MULTISELECT'
            ? (value as string[]).map((v) => label(a.id, v)).join(', ')
            : null;
      return {
        key: a.key,
        type: a.type,
        name: pick(attributeText, a.id, 'name', locales, a.key) ?? a.key,
        unit: pick(attributeText, a.id, 'unit', locales),
        value,
        label: text,
        ...(a.type === 'MULTISELECT'
          ? {
              options: (schema.options.get(a.id) ?? []).map((o) => ({
                value: o.value,
                label: label(a.id, o.value),
              })),
            }
          : {}),
      };
    });
  }

  /**
   * İstenen alanlardan kategoride tek seçimli olanlar: adı ve bütün seçenekleri, verilen sırayla
   * (ürün seçenekleri, ADR-0138).
   */
  async selectAttributes<K extends string>(
    market: Market,
    locale: Locale,
    categoryId: string,
    keys: readonly K[],
  ) {
    const schema = await this.effectiveSchema(market, categoryId);
    const locales = this.fallbacks(market, locale);
    const wanted = keys.flatMap((key) =>
      schema.attributes
        .filter((a) => a.key === key && a.type === 'SELECT' && a.dependsOn === null)
        .map((a) => ({ key, id: a.id, options: schema.options.get(a.id) ?? [] })),
    );
    if (wanted.length === 0) return [];
    const db = this.databases.db(market);
    const [names, labels] = await Promise.all([
      loadTranslations(
        db,
        'ATTRIBUTE',
        wanted.map((a) => a.id),
        locales,
      ),
      loadTranslations(
        db,
        'OPTION',
        wanted.flatMap((a) => a.options.map((o) => o.id)),
        locales,
      ),
    ]);
    return wanted.map(({ key, id, options }) => ({
      key,
      name: pick(names, id, 'name', locales, key) ?? key,
      options: options.map((o) => ({
        value: o.value,
        label: pick(labels, o.id, 'name', locales, o.value) ?? o.value,
      })),
    }));
  }

  /** Bağımlı alanın seçenekleri (ör. seçilen markanın modelleri). */
  async dependentOptions(
    market: Market,
    locale: Locale,
    categoryId: string,
    key: string,
    parentValue: string,
  ) {
    const schema = await this.effectiveSchema(market, categoryId);
    const attribute = schema.attributes.find((a) => a.key === key && a.dependsOn !== null);
    const parentDef = schema.attributes.find((a) => a.key === attribute?.dependsOn);
    const parent = parentDef
      ? schema.options.get(parentDef.id)?.find((o) => o.value === parentValue)
      : undefined;
    if (!attribute || !parent) {
      throw new AppException('catalog.errors.attributeNotFound', HttpStatus.NOT_FOUND);
    }
    const options = (schema.options.get(attribute.id) ?? []).filter(
      (o) => o.parentOptionId === parent.id,
    );
    const locales = this.fallbacks(market, locale);
    const text = await loadTranslations(
      this.databases.db(market),
      'OPTION',
      options.map((o) => o.id),
      locales,
    );
    return options.map((o) => ({
      value: o.value,
      label: pick(text, o.id, 'name', locales, o.value) ?? o.value,
    }));
  }

  /** Alanın etkin seçenekleri vitrin için: ad, afiş ve panelden eklenme günü, liste sırasıyla. */
  async optionShowcase(market: Market, locale: Locale, categoryId: string, key: string) {
    const schema = await this.effectiveSchema(market, categoryId);
    const attribute = schema.attributes.find((a) => a.key === key);
    if (!attribute) return [];
    const db = this.databases.db(market);
    const rows = await db.attributeOption.findMany({
      where: { attributeId: optionsOwnerId(attribute), archivedAt: null },
      select: { id: true, value: true, imageKey: true, addedAt: true },
      orderBy: [{ sortOrder: 'asc' }, { value: 'asc' }],
    });
    const locales = this.fallbacks(market, locale);
    const text = await loadTranslations(
      db,
      'OPTION',
      rows.map((row) => row.id),
      locales,
    );
    return rows.map((row) => ({
      value: row.value,
      name: pick(text, row.id, 'name', locales, row.value) ?? row.value,
      imageKey: row.imageKey,
      addedAt: row.addedAt,
    }));
  }

  /** Kategorinin alt kategorileri (yoksa kök kategoriler): ad ve adres parçası, ağaç sırasıyla. */
  async children(market: Market, locale: Locale, parentId: string | null) {
    const rows = (await this.visible(market)).filter((r) => r.parentId === parentId);
    return this.links(market, locale, rows);
  }

  /** Mağaza bölümünün seçenekleri (giydirme d4), gösterim sırasıyla; kapalı kategoriler düşer. */
  async department(market: Market, locale: Locale, id: DepartmentId) {
    const visible = await this.visible(market);
    interface Node {
      readonly key: string;
      readonly row: CategoryRow;
      readonly children: Node[];
    }
    const nodes = new Map<string, Node>();
    const roots: Node[] = [];
    // `visible` üstten alta sıralı: üst kategori her zaman önce gelir.
    for (const row of visible) {
      const node: Node = { key: row.key, row, children: [] };
      nodes.set(row.id, node);
      (row.parentId ? nodes.get(row.parentId)!.children : roots).push(node);
    }
    const department = resolveDepartments<Node>(roots).find((d) => d.id === id);
    const options = department?.groups.flatMap((group) => group.options) ?? [];
    return this.links(
      market,
      locale,
      [...new Set(options)].map((option) => option.row),
    );
  }

  private async links(market: Market, locale: Locale, rows: readonly CategoryRow[]) {
    const ids = rows.map((r) => r.id);
    const locales = this.fallbacks(market, locale);
    const [names, slugs] = await Promise.all([
      loadTranslations(this.databases.db(market), 'CATEGORY', ids, locales),
      this.slugs(market, ids, locale),
    ]);
    return rows.map((r) => ({
      id: r.id,
      name: pick(names, r.id, 'name', locales, r.key) ?? r.key,
      slug: slugs.get(r.id) ?? r.id,
    }));
  }

  /** Arama süzgeçleri: kategorinin süzülebilir alanları ve sayım değerlerinin etiketleri. */
  async facetSchema(market: Market, locale: Locale, categoryId: string): Promise<FacetSchema> {
    const schema = await this.effectiveSchema(market, categoryId);
    const locales = this.fallbacks(market, locale);
    const db = this.databases.db(market);
    const filterable = schema.attributes.filter(
      (a) => a.filterable && FACET_TYPES.includes(a.type),
    );
    const text = await loadTranslations(
      db,
      'ATTRIBUTE',
      filterable.map((a) => a.id),
      locales,
    );
    return {
      attributes: filterable.map((a) => ({
        key: a.key,
        type: a.type,
        name: pick(text, a.id, 'name', locales, a.key) ?? a.key,
        unit: pick(text, a.id, 'unit', locales),
        dependsOn: a.dependsOn,
      })),
      labels: async (wanted) => {
        const picked: { key: string; option: OptionRef }[] = [];
        for (const a of filterable) {
          const values = new Set(wanted.get(a.key) ?? []);
          for (const option of schema.options.get(a.id) ?? []) {
            if (values.has(option.value)) picked.push({ key: a.key, option });
          }
        }
        const names = await loadTranslations(
          db,
          'OPTION',
          picked.map((p) => p.option.id),
          locales,
        );
        const result = new Map<string, Map<string, string>>();
        for (const { key, option } of picked) {
          const byValue = result.get(key) ?? new Map<string, string>();
          byValue.set(
            option.value,
            pick(names, option.id, 'name', locales, option.value) ?? option.value,
          );
          result.set(key, byValue);
        }
        return result;
      },
    };
  }
}
