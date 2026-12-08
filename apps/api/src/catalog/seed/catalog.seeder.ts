import { LOCALES, type Market } from '@argus/types';
import { reservedSegments } from '@argus/config';
import { slugify } from '@argus/i18n';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service.js';
import { AUDIT_ACTIONS } from '../../auth/auth.types.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { DatabaseRouter } from '../../infra/database-router.js';
import { CatalogService } from '../catalog.service.js';
import type { Entity } from '../translations.js';
import { CATALOG, type SeedCategory, type Text } from './catalog.data.js';
import { stableId } from './stable-id.js';

type Tx = Prisma.TransactionClient;

interface ParentRow {
  readonly id: string;
  readonly path: string;
  readonly depth: number;
  readonly listingType: SeedCategory['listingType'] & string;
}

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
            // Formda üst kategorinin alanları önce gelir (sıra tüm mirasta ortak sayıdır).
            sortOrder: row.depth * 100 + order,
          },
        });
        result.attributes += 1;
      }
      await this.missingTranslations(tx, 'ATTRIBUTE', def.id, 'name', attribute.name);
      if (attribute.unit)
        await this.missingTranslations(tx, 'ATTRIBUTE', def.id, 'unit', attribute.unit);

      const parentDef = attribute.dependsOn
        ? await tx.attributeDefinition.findUnique({
            where: { categoryId_key: { categoryId: row.id, key: attribute.dependsOn } },
          })
        : null;
      for (const [position, option] of (attribute.options ?? []).entries()) {
        let existing = await tx.attributeOption.findUnique({
          where: { attributeId_value: { attributeId: def.id, value: option.value } },
        });
        if (!existing) {
          const parentOption =
            parentDef && option.parent
              ? await tx.attributeOption.findUnique({
                  where: { attributeId_value: { attributeId: parentDef.id, value: option.parent } },
                })
              : null;
          if (option.parent && !parentOption) {
            throw new Error(`Üst seçenek yok: ${node.key}.${attribute.key}=${option.value}`);
          }
          existing = await tx.attributeOption.create({
            data: {
              id: stableId(`option:${def.id}:${option.value}`),
              attributeId: def.id,
              value: option.value,
              parentOptionId: parentOption?.id ?? null,
              sortOrder: position,
            },
          });
          result.options += 1;
        }
        await this.missingTranslations(tx, 'OPTION', existing.id, 'name', option.label);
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
