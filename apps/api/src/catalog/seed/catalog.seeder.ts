import { getMarketConfig, reservedSegments } from '@argus/config';
import { currencySymbol, slugify } from '@argus/i18n';
import { LOCALES, type Market } from '@argus/types';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service.js';
import { AUDIT_ACTIONS } from '../../auth/auth.types.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { DatabaseRouter } from '../../infra/database-router.js';
import { batches } from '../batches.js';
import { CatalogService } from '../catalog.service.js';
import { loadTranslations, type Entity } from '../translations.js';
import { CATALOG, type SeedAttribute, type SeedCategory, type Text } from './catalog.data.js';
import { stableId } from './stable-id.js';

type Tx = Prisma.TransactionClient;

interface ParentRow {
  readonly id: string;
  readonly path: string;
  readonly depth: number;
  readonly listingType: SeedCategory['listingType'] & string;
}

/** Marketin para birimi simgesi, her dilde. */
const currencyText = (market: Market): Text => {
  const { currency } = getMarketConfig(market);
  return {
    tr: currencySymbol(currency, 'tr'),
    bg: currencySymbol(currency, 'bg'),
    en: currencySymbol(currency, 'en'),
  };
};

export interface SeedResult {
  categories: number;
  attributes: number;
  options: number;
}

/**
 * Başlangıç kataloğunu bir markete yükler. Yalnızca eksik kayıtları ekler (yeniden çalıştırmak
 * güvenlidir, yönetim paneli değişiklikleri korunur). Kimlikler addan türetilir: iki markette aynı.
 */
@Injectable()
export class CatalogSeeder {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly catalog: CatalogService,
    private readonly audit: AuditService,
  ) {}

  async seed(market: Market, tree: readonly SeedCategory[] = CATALOG): Promise<SeedResult> {
    const result: SeedResult = { categories: 0, attributes: 0, options: 0 };
    await this.databases.db(market).$transaction(
      async (tx) => {
        for (const [index, node] of tree.entries()) {
          await this.visit(tx, market, node, null, index, result);
        }
        await this.audit.record(tx, market, {
          action: AUDIT_ACTIONS.catalogSeeded,
          metadata: { ...result },
        });
      },
      { timeout: 120_000 },
    );
    this.catalog.invalidate(market);
    return result;
  }

  private async visit(
    tx: Tx,
    market: Market,
    node: SeedCategory,
    parent: ParentRow | null,
    index: number,
    result: SeedResult,
  ) {
    if (node.markets && !node.markets.includes(market)) return;
    const listingType = node.listingType ?? parent?.listingType;
    if (!listingType) throw new Error(`Kök kategoride ilan tipi yok: ${node.key}`);

    let row = await tx.category.findUnique({ where: { key: node.key } });
    if (!row) {
      const id = stableId(`category:${node.key}`);
      row = await tx.category.create({
        data: {
          id,
          key: node.key,
          parentId: parent?.id ?? null,
          path: `${parent?.path ?? '/'}${id}/`,
          depth: (parent?.depth ?? -1) + 1,
          listingType,
          icon: node.icon ?? null,
          sortOrder: index,
          enabled: !node.disabled,
        },
      });
      result.categories += 1;
    }
    await this.missingTranslations(tx, 'CATEGORY', row.id, 'name', node.name);
    await this.missingSlugs(tx, row.id, parent?.id ?? null, node.name);

    for (const [order, attribute] of (node.attributes ?? []).entries()) {
      if (attribute.markets && !attribute.markets.includes(market)) continue;
      let def = await tx.attributeDefinition.findUnique({
        where: { categoryId_key: { categoryId: row.id, key: attribute.key } },
      });
      if (!def) {
        def = await tx.attributeDefinition.create({
          data: {
            id: stableId(`attribute:${node.key}:${attribute.key}`),
            categoryId: row.id,
            key: attribute.key,
            type: attribute.type,
            required: attribute.required ?? false,
            filterable: attribute.filterable ?? false,
            dependsOn: attribute.dependsOn ?? null,
            minValue: attribute.min ?? null,
            maxValue: attribute.max ?? null,
            maxLength: attribute.maxLength ?? null,
            optionsFromId: attribute.optionsFrom
              ? stableId(`attribute:${attribute.optionsFrom}:${attribute.key}`)
              : null,
            // Formda üst kategorinin alanları önce gelir (sıra tüm mirasta ortak sayıdır).
            sortOrder: row.depth * 100 + order,
          },
        });
        result.attributes += 1;
      }
      await this.missingTranslations(tx, 'ATTRIBUTE', def.id, 'name', attribute.name);
      const unit = attribute.currencyUnit ? currencyText(market) : attribute.unit;
      if (unit) await this.missingTranslations(tx, 'ATTRIBUTE', def.id, 'unit', unit);

      if (attribute.options) {
        await this.options(tx, node, attribute, def.id, row.path, result);
      }
    }

    for (const [childIndex, child] of (node.children ?? []).entries()) {
      await this.visit(
        tx,
        market,
        child,
        { id: row.id, path: row.path, depth: row.depth, listingType },
        childIndex,
        result,
      );
    }
  }

  /** Eksik seçenekler ve etiketleri, toplu: araç listesi 12 bin seçenektir (giydirme b3). */
  private async options(
    tx: Tx,
    node: SeedCategory,
    attribute: SeedAttribute,
    attributeId: string,
    path: string,
    result: SeedResult,
  ) {
    const options = attribute.options ?? [];
    const idsOf = async (id: string) =>
      new Map(
        (
          await tx.attributeOption.findMany({
            where: { attributeId: id },
            select: { id: true, value: true },
          })
        ).map((option) => [option.value, option.id]),
      );
    const ids = await idsOf(attributeId);
    const parentDef = attribute.dependsOn
      ? await this.definitionOnPath(tx, path, attribute.dependsOn)
      : null;
    const parents = parentDef ? await idsOf(parentDef.id) : new Map<string, string>();

    const missing = options.flatMap((option, position) => {
      if (ids.has(option.value)) return [];
      const parentOptionId = option.parent ? parents.get(option.parent) : undefined;
      if (option.parent && !parentOptionId) {
        throw new Error(`Üst seçenek yok: ${node.key}.${attribute.key}=${option.value}`);
      }
      const id = stableId(`option:${attributeId}:${option.value}`);
      ids.set(option.value, id);
      return [
        {
          id,
          attributeId,
          value: option.value,
          parentOptionId: parentOptionId ?? null,
          sortOrder: position,
        },
      ];
    });
    for (const data of batches(missing)) await tx.attributeOption.createMany({ data });
    result.options += missing.length;
    // İlk kurulumda sıra zaten doğru yazıldı.
    if (missing.length > 0 && missing.length < options.length) await this.reorder(tx, options, ids);

    // Etiketi tam olan seçenek atlanır: her ayağa kalkışta on binlerce satır yazılmaya çalışılmaz.
    const labels = await loadTranslations(tx, 'OPTION', [...ids.values()]);
    const texts = options.flatMap((option) => {
      const entityId = ids.get(option.value)!;
      const present = labels.get(entityId)?.get('name') ?? {};
      return LOCALES.filter((locale) => present[locale] === undefined).map((locale) => ({
        entity: 'OPTION' as const,
        entityId,
        locale,
        field: 'name',
        value: option.label[locale],
      }));
    });
    for (const data of batches(texts)) {
      await tx.translation.createMany({ data, skipDuplicates: true });
    }
  }

  /** Bağlanılan alan kategorinin kendisinde ya da üst kategorilerindedir; en yakını geçerlidir. */
  private async definitionOnPath(tx: Tx, path: string, key: string) {
    for (const categoryId of path.split('/').filter(Boolean).reverse()) {
      const def = await tx.attributeDefinition.findUnique({
        where: { categoryId_key: { categoryId, key } },
      });
      if (def) return def;
    }
    return null;
  }

  /**
   * Liste büyüdüyse seçenekler tohumdaki sıraya girer; büyümediyse çağrılmaz ve personelin panelden
   * verdiği sıra korunur. Personelin eklediği seçeneğin sırasına hiç dokunulmaz.
   */
  private async reorder(
    tx: Tx,
    options: NonNullable<SeedAttribute['options']>,
    ids: ReadonlyMap<string, string>,
  ) {
    const rows = options.map((option, position) => ({ id: ids.get(option.value)!, position }));
    for (const batch of batches(rows)) {
      await tx.$executeRaw`UPDATE "AttributeOption" o SET "sortOrder" = v."position"
        FROM unnest(${batch.map((row) => row.id)}::uuid[], ${batch.map((row) => row.position)}::int[])
          AS v("id", "position")
        WHERE o."id" = v."id" AND o."sortOrder" <> v."position"`;
    }
  }

  private async missingTranslations(
    tx: Tx,
    entity: Entity,
    entityId: string,
    field: string,
    text: Text,
  ) {
    await tx.translation.createMany({
      data: LOCALES.map((locale) => ({ entity, entityId, locale, field, value: text[locale] })),
      skipDuplicates: true,
    });
  }

  /** Eksik adres parçaları: addan; doluysa üst kategorinin parçasıyla, gerekirse sayıyla. */
  private async missingSlugs(tx: Tx, categoryId: string, parentId: string | null, name: Text) {
    for (const locale of LOCALES) {
      const has = await tx.categorySlug.findUnique({
        where: { categoryId_locale: { categoryId, locale } },
      });
      if (has) continue;
      const base = slugify(name[locale]) || categoryId.slice(0, 8);
      const parentSlug = parentId
        ? (
            await tx.categorySlug.findUnique({
              where: { categoryId_locale: { categoryId: parentId, locale } },
            })
          )?.slug
        : undefined;
      const candidates = [base, ...(parentSlug ? [`${parentSlug}-${base}`] : [])];
      for (let n = 2; ;) {
        const slug = candidates.shift() ?? `${base}-${n++}`;
        const taken =
          reservedSegments(locale).includes(slug) ||
          (await tx.categorySlug.findUnique({ where: { locale_slug: { locale, slug } } }));
        if (!taken) {
          await tx.categorySlug.create({ data: { categoryId, locale, slug } });
          break;
        }
      }
    }
  }
}
