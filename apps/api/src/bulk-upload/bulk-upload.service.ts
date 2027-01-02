import { getMarketConfig, isDepositCategory } from '@argus/config';
import { createTranslator, currencySymbol, type MessageKey } from '@argus/i18n';
import { LOCALES, type Locale, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { actorOf, type AuthUser } from '../auth/auth.types.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { AppException } from '../common/app.exception.js';
import { buildXlsx, type Sheet } from '../finance-reports/xlsx.js';
import { Prisma, type ListingStatus } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { PlacesService } from '../places/places.service.js';
import { hasActiveStore } from '../stores/store-stock.js';
import { VARIANT_AXES } from '../variants/variant-rules.js';
import {
  CODE_MAX,
  FIXED_COLUMNS,
  readProducts,
  type BulkAttribute,
  type BulkContext,
  type BulkIssue,
  type BulkIssueCode,
  type BulkProduct,
  type FixedColumn,
} from './bulk-rows.js';
import { readTable, UnreadableTable, type TableRow } from './table-reader.js';

const fail = (key: MessageKey, status = HttpStatus.CONFLICT, values = {}) =>
  new AppException(key, status, { values });

/** Yüklenen dosyanın satırları (ilki başlık); okunamayan ve çok uzun dosya reddedilir. */
export function uploadedRows(file: Uint8Array, locale: Locale, max: number): TableRow[] {
  let rows: TableRow[];
  try {
    rows = readTable(file, locale);
  } catch (error) {
    if (!(error instanceof UnreadableTable)) throw error;
    throw fail('listing.errors.bulkUnreadable', HttpStatus.BAD_REQUEST);
  }
  if (rows.length - 1 > max) {
    throw fail('listing.errors.bulkTooManyRows', HttpStatus.BAD_REQUEST, { max });
  }
  return rows;
}

export interface BulkTarget {
  readonly categoryId: string;
  readonly placeId: string;
  readonly parcelSize: 'S' | 'M' | 'L';
  readonly shippingPayer: 'BUYER' | 'SELLER';
  /** Yoksa yalnızca önizleme: hiçbir şey yazılmaz. */
  readonly commit: boolean;
}

/** Kategori şemasının kodları satıcının okuduğu nedenlere. */
const SCHEMA_CODES: Readonly<Record<string, BulkIssueCode>> = {
  too_small: 'invalid',
  too_big: 'tooBig',
};

/**
 * Excel veya CSV ile toplu ürün yükleme (ADR-0139). Dosya saklanmaz: önizleme ve oluşturma aynı
 * dosyayı aynı kurallarla okur. Hatasız ürünler taslak olur; ürün kodu satıcıda tektir, aynı dosya
 * ikinci kez yüklenirse yeni ürün oluşmaz.
 */
@Injectable()
export class BulkUploadService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly catalog: CatalogService,
    private readonly places: PlacesService,
  ) {}

  /** Kategorinin boş şablonu: ürün sayfası, açıklamalar ve açılır listelerin değerleri. */
  async template(auth: AuthUser, locale: Locale, categoryId: string) {
    const { market } = auth;
    await this.assertStore(auth);
    const category = await this.category(market, locale, categoryId);
    const attributes = await this.attributes(market, categoryId);
    const t = createTranslator(locale);
    const at = LOCALES.indexOf(locale);
    const nameOf = (attribute: BulkAttribute) => attribute.names[at] ?? attribute.key;
    const selects = attributes.filter((a) => a.options.length > 0);
    const valuesName = t('listing.bulk.sheets.values');
    const star = (name: string, required: boolean) => (required ? `${name} *` : name);

    const products: Sheet = {
      name: t('listing.bulk.sheets.products'),
      columns: [
        ...FIXED_COLUMNS.map((column) => ({
          header: star(t(`listing.bulk.columns.${column}`), true),
          type: 'text' as const,
          width: column === 'title' || column === 'description' ? 42 : 16,
        })),
        ...attributes.map((attribute) => {
          const index = selects.indexOf(attribute);
          return {
            header: star(nameOf(attribute), attribute.required),
            type: 'text' as const,
            width: 18,
            // Çoklu seçimde virgülle birden çok değer yazılır: açılır liste tek değer seçtirir.
            ...(index >= 0 && attribute.type === 'SELECT'
              ? {
                  choices: { sheet: valuesName, column: index, count: attribute.options.length },
                }
              : {}),
          };
        }),
      ],
      rows: [],
    };
    const guide: Sheet = {
      name: t('listing.bulk.sheets.guide'),
      columns: [
        { header: t('listing.bulk.guide.column'), type: 'text', width: 28 },
        { header: t('listing.bulk.guide.rule'), type: 'text', width: 110 },
      ],
      rows: [
        ...FIXED_COLUMNS.map((column) => [
          t(`listing.bulk.columns.${column}`),
          t(`listing.bulk.guide.${column}`),
        ]),
        ...attributes.map((attribute) => [
          nameOf(attribute),
          t(`listing.bulk.guide.types.${attribute.type}`),
        ]),
        ...(attributes.some((a) => (VARIANT_AXES as readonly string[]).includes(a.key))
          ? [[t('listing.bulk.guide.variantsTitle'), t('listing.bulk.guide.variants')]]
          : []),
      ],
    };
    const values: Sheet = {
      name: valuesName,
      columns: selects.map((attribute) => ({
        header: nameOf(attribute),
        type: 'text',
        width: 22,
      })),
      rows: Array.from({ length: Math.max(0, ...selects.map((a) => a.options.length)) }, (_, r) =>
        selects.map((attribute) => {
          const option = attribute.options[r];
          return option ? (option.labels[at] ?? option.value) : null;
        }),
      ),
    };
    const file = buildXlsx(selects.length > 0 ? [products, guide, values] : [products, guide], {
      currencySymbol: currencySymbol(getMarketConfig(market).currency, locale),
    });
    return {
      name: `argus-${category.path.at(-1)!.slug}.xlsx`,
      file: Buffer.from(file).toString('base64'),
    };
  }

  async run(auth: AuthUser, locale: Locale, target: BulkTarget, file: Uint8Array) {
    const { market } = auth;
    const config = getMarketConfig(market);
    const { bulkUpload, stock } = config.stores;
    await this.assertStore(auth);
    await this.category(market, locale, target.categoryId);
    const place = await this.places.find(market, target.placeId);
    if (!place || place.level < 2)
      throw fail('listing.errors.placeRequired', HttpStatus.BAD_REQUEST);

    const rows = uploadedRows(file, locale, bulkUpload.maxRows);
    const attributes = await this.attributes(market, target.categoryId);
    const translators = LOCALES.map((l) => createTranslator(l));
    const context: BulkContext = {
      attributes,
      names: Object.fromEntries(
        FIXED_COLUMNS.map((column) => [
          column,
          translators.map((t) => t(`listing.bulk.columns.${column}`)),
        ]),
      ) as Record<FixedColumn, string[]>,
      currency: config.currency,
      locale,
      maxPriceMinor: config.listing.maxPriceMinor,
      maxStock: stock.max,
      maxVariants: stock.maxVariants,
    };
    const sheet = readProducts(rows, context);
    const at = LOCALES.indexOf(locale);
    const label = (column: string): string => {
      const key = column.replace(/^attributes\./, '');
      const attribute = attributes.find((a) => a.key === key);
      if (column !== key && attribute) return attribute.names[at] ?? key;
      return context.names[column as FixedColumn]?.[at] ?? key;
    };
    const checked = await Promise.all(
      sheet.products.map((product) => this.checked(market, target.categoryId, product)),
    );
    const known = await this.known(this.databases.db(market), auth.userId, checked);
    const created = target.commit
      ? await this.create(auth, locale, target, checked.filter(isValid))
      : new Map<string, string>();

    return {
      ignored: sheet.ignored,
      missing: sheet.missing.map(label),
      created: created.size,
      maxDrafts: bulkUpload.maxDrafts,
      products: checked.map((product) => {
        const existing = product.code ? known.get(product.code) : undefined;
        const id = created.get(product.code) ?? existing?.id ?? null;
        return {
          code: product.code,
          line: product.line,
          title: product.title,
          price:
            product.priceMinor === null
              ? null
              : { amountMinor: product.priceMinor, currency: config.currency },
          stock: product.stock,
          variants: product.variants.length,
          issues: product.issues.map((issue) => ({ ...issue, column: label(issue.column) })),
          /** Oluşan ya da bu kodla önceden duran ilan; fotoğraflar buna yüklenir. */
          listingId: id,
          status: created.has(product.code) ? ('DRAFT' as const) : (existing?.status ?? null),
        };
      }),
    };
  }

  /** Kategorinin kuralları ilan formuyla aynı yerden (`catalog.validate`). */
  private async checked(
    market: Market,
    categoryId: string,
    product: BulkProduct,
  ): Promise<BulkProduct> {
    const values = { ...product.attributes };
    // Seçenekli üründe zorunlu beden tek değerlidir: ilk seçeneğinki yazılır (ADR-0138).
    const result = await this.catalog.validate(market, categoryId, values);
    if (result.ok) return { ...product, attributes: result.values };
    const flagged = new Set(product.issues.map((issue) => issue.column));
    const issues: BulkIssue[] = result.issues
      // Anlaşılmayan değer zaten yazıldı; şema aynı alana bir de "eksik" demesin.
      .filter(({ field }) => !flagged.has(field))
      .map(({ field, code }) => ({
        line: product.line,
        column: field,
        code:
          code === 'invalid_type' && values[field.replace(/^attributes\./, '')] === undefined
            ? 'required'
            : (SCHEMA_CODES[code] ?? 'invalid'),
      }));
    return { ...product, issues: [...product.issues, ...issues] };
  }

  /**
   * Hatasız ürünleri taslak yapar: kod → ilan kimliği. Satıcının satırı kilitlenir; aynı dosyanın
   * iki kez gönderilmesi ürünü iki kez oluşturmaz.
   */
  private async create(
    auth: AuthUser,
    locale: Locale,
    target: BulkTarget,
    products: readonly BulkProduct[],
  ): Promise<Map<string, string>> {
    const { market, userId } = auth;
    const config = getMarketConfig(market);
    if (products.length === 0) return new Map();
    return this.databases.db(market).$transaction(async (tx) => {
      await tx.$queryRaw(
        Prisma.sql`SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE`,
      );
      const known = await this.known(tx, userId, products);
      const fresh = products.filter((product) => !known.has(product.code));
      const drafts = await tx.listing.count({ where: { sellerId: userId, status: 'DRAFT' } });
      const max = config.stores.bulkUpload.maxDrafts;
      if (drafts + fresh.length > max) {
        throw fail('listing.errors.tooManyDrafts', HttpStatus.CONFLICT, { max });
      }
      const rows = await tx.listing.createManyAndReturn({
        data: fresh.map((product) => ({
          sellerId: userId,
          categoryId: target.categoryId,
          status: 'DRAFT' as const,
          sellerCode: product.code,
          title: product.title,
          description: product.description,
          originalLocale: locale,
          attributes: product.attributes as Prisma.InputJsonObject,
          priceMinor: BigInt(product.priceMinor!),
          currency: config.currency,
          delivery: ['SHIPPING' as const],
          safePayment: true,
          parcelSize: target.parcelSize,
          shippingPayer: target.shippingPayer,
          placeId: target.placeId,
          stock: product.stock,
          hasVariants: product.variants.length > 0,
        })),
        select: { id: true, sellerCode: true },
      });
      const ids = new Map(rows.map((row) => [row.sellerCode!, row.id]));
      await tx.listingVariant.createMany({
        data: fresh.flatMap((product) =>
          product.variants.map((variant, sortOrder) => ({
            listingId: ids.get(product.code)!,
            size: variant.size ?? '',
            color: variant.color ?? '',
            stock: variant.stock,
            sortOrder,
          })),
        ),
      });
      await tx.listingEvent.createMany({
        data: rows.map((row) => ({
          listingId: row.id,
          fromStatus: null,
          toStatus: 'DRAFT' as const,
          actorId: actorOf(auth),
        })),
      });
      return ids;
    });
  }

  /** Satıcının bu kodlarla duran ilanları. */
  private async known(
    db: Pick<Prisma.TransactionClient, 'listing'>,
    sellerId: string,
    products: readonly BulkProduct[],
  ): Promise<Map<string, { readonly id: string; readonly status: ListingStatus }>> {
    const rows = await db.listing.findMany({
      where: { sellerId, sellerCode: { in: products.map((p) => p.code).filter(Boolean) } },
      select: { id: true, status: true, sellerCode: true },
    });
    return new Map(rows.map(({ id, status, sellerCode }) => [sellerCode!, { id, status }]));
  }

  private async assertStore({ market, userId }: AuthUser): Promise<void> {
    if (await hasActiveStore(this.databases.db(market), userId, new Date())) return;
    throw fail('listing.errors.bulkStoreOnly');
  }

  /** Yalnızca kargoyla satılan ürünün son kategorisi (araç, emlak, dijital ürün değil). */
  private async category(market: Market, locale: Locale, categoryId: string) {
    const category = await this.catalog.listingCategory(market, locale, categoryId);
    if (
      !category.leaf ||
      category.listingType !== 'PHYSICAL' ||
      isDepositCategory(
        getMarketConfig(market).deposit,
        category.path.map(({ key }) => key),
      )
    ) {
      throw fail('listing.errors.bulkCategory', HttpStatus.BAD_REQUEST);
    }
    return category;
  }

  /** Dosyada yazılabilen alanlar; üst seçime bağlı olanlar ve tarihler taslakta doldurulur. */
  private async attributes(market: Market, categoryId: string): Promise<BulkAttribute[]> {
    const schemas = await Promise.all(
      LOCALES.map((locale) => this.catalog.publicSchema(market, locale, categoryId)),
    );
    const byKey = schemas.map((schema) => new Map(schema.attributes.map((a) => [a.key, a])));
    return schemas[0]!.attributes
      .filter((a) => a.dependsOn === null && a.type !== 'DATE')
      .map((attribute) => {
        const versions = byKey.map((map) => map.get(attribute.key)!);
        return {
          key: attribute.key,
          type: attribute.type,
          required: attribute.required,
          names: versions.map((version) => version.name),
          options: attribute.options.map(({ value }, i) => ({
            value,
            labels: versions.map((version) => version.options[i]?.label ?? value),
          })),
        };
      });
  }
}

const isValid = (product: BulkProduct): boolean =>
  product.issues.length === 0 && product.code.length <= CODE_MAX && product.stock !== null;
