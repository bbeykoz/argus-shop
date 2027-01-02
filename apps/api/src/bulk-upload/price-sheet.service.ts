import { getMarketConfig, isDepositCategory } from '@argus/config';
import { createTranslator, currencySymbol } from '@argus/i18n';
import { LOCALES, type Locale, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { AppException } from '../common/app.exception.js';
import { DigitalDeliveryService } from '../digital/digital-delivery.service.js';
import { digitalDeliveryOf } from '../digital/digital-codes.service.js';
import { buildXlsx, type CellValue, type Column, type Sheet } from '../finance-reports/xlsx.js';
import type { Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { ListingsService } from '../listings/listings.service.js';
import { hasActiveStore, stockableListing } from '../stores/store-stock.js';
import { VARIANT_AXES, type VariantAxis } from '../variants/variant-rules.js';
import { VariantsService } from '../variants/variants.service.js';
import { uploadedRows } from './bulk-upload.service.js';
import {
  planChanges,
  priceNow,
  PRICE_COLUMNS,
  readPriceRows,
  type PlannedChange,
  type PriceColumn,
  type PriceIssue,
  type SheetListing,
  type SheetVariant,
  type ValueChange,
} from './price-rows.js';

export const PRICE_SCOPES = ['all', 'low'] as const;
export type PriceScope = (typeof PRICE_SCOPES)[number];

/** Aynı anda işlenen ilan: dosya uzun olsa da veritabanı havuzu dolmaz. */
const PARALLEL = 4;
const SELECT = {
  id: true,
  number: true,
  sellerCode: true,
  title: true,
  status: true,
  priceMinor: true,
  stock: true,
  delivery: true,
  safePayment: true,
  attributes: true,
  expiresAt: true,
  categoryId: true,
  category: { select: { listingType: true } },
  variants: { orderBy: { sortOrder: 'asc' } },
} satisfies Prisma.ListingSelect;
type Row = Prisma.ListingGetPayload<{ select: typeof SELECT }>;

/** Dosyanın bir satırı: seçeneksiz ürün ya da ürünün bir seçeneği. */
interface SheetRow {
  readonly listing: SheetListing;
  readonly variant: SheetVariant | null;
  readonly price: number | null;
  readonly newPrice: number | null;
  readonly stock: number | null;
  readonly newStock: number | null;
}

/** Uygulanan kısım; fiyat reddedilse de stok değişmiş olabilir. */
interface Outcome {
  readonly price: boolean;
  readonly stock: boolean;
  readonly issue: PriceIssue | null;
}

/**
 * Excel ile toplu fiyat ve stok güncelleme (ADR-0151). Satıcı ürünlerini dosya olarak indirir,
 * yeni değerleri yazar ve yükler. Dosya saklanmaz: önizleme ve uygulama aynı dosyayı aynı
 * kurallarla okur. Her değişiklik ilanın kendi servisinden geçer; moderasyon, fiyat geçmişi ve
 * stok kilidi atlanmaz.
 */
@Injectable()
export class PriceSheetService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly catalog: CatalogService,
    private readonly listings: ListingsService,
    private readonly stocks: DigitalDeliveryService,
    private readonly variants: VariantsService,
  ) {}

  /** Satıcının fiyatlı ilanları; sığmayanlar `next` ile sonraki dosyaya kalır. */
  async download(
    auth: AuthUser,
    locale: Locale,
    { scope, after }: { readonly scope: PriceScope; readonly after: number },
  ) {
    const { market, userId } = auth;
    await this.assertStore(auth);
    const { bulkUpload, stock } = getMarketConfig(market).stores;
    const found = await this.databases.db(market).listing.findMany({
      where: {
        sellerId: userId,
        number: { gt: after },
        priceMinor: { not: null },
        AND: [
          {
            OR: [
              { status: { in: ['DRAFT', 'PENDING_REVIEW', 'ACTIVE', 'PASSIVE'] } },
              // Stoğu bittiği için satılan ürün yeni adetle yeniden açılır.
              { status: 'SOLD', stock: { not: null } },
            ],
          },
          ...(scope === 'low'
            ? [
                {
                  OR: [
                    { stock: { lte: stock.lowAt } },
                    { variants: { some: { stock: { lte: stock.lowAt } } } },
                  ],
                },
              ]
            : []),
        ],
      },
      orderBy: { number: 'asc' },
      take: bulkUpload.maxRows + 1,
      select: SELECT,
    });
    const fitting: Row[] = [];
    let count = 0;
    for (const row of found) {
      const size = Math.max(1, row.variants.length);
      if (fitting.length > 0 && count + size > bulkUpload.maxRows) break;
      fitting.push(row);
      count += size;
    }
    const listings = await this.sheetListings(market, locale, fitting);
    const rows = listings.flatMap((listing): SheetRow[] =>
      (listing.variants.length > 0 ? listing.variants : [null]).map((variant) => ({
        listing,
        variant,
        price: priceNow(listing, variant),
        newPrice: null,
        stock: variant ? variant.stock : listing.stock,
        newStock: null,
      })),
    );
    return {
      ...this.workbook(market, locale, rows, 'products'),
      listings: fitting.length,
      next: fitting.length < found.length ? fitting.at(-1)!.number : null,
    };
  }

  async run(
    auth: AuthUser,
    locale: Locale,
    file: Uint8Array,
    options: { readonly commit: boolean; readonly large: boolean },
  ) {
    const { market } = auth;
    const config = getMarketConfig(market);
    await this.assertStore(auth);
    const table = uploadedRows(file, locale, config.stores.bulkUpload.maxRows);
    const translators = LOCALES.map((l) => createTranslator(l));
    const names = Object.fromEntries(
      PRICE_COLUMNS.map((column) => [
        column,
        translators.map((t) => t(`listing.bulk.prices.columns.${column}`)),
      ]),
    ) as Record<PriceColumn, string[]>;
    const label = (column: PriceColumn) => names[column][LOCALES.indexOf(locale)]!;
    const sheet = readPriceRows(table, names, locale);
    const numbers = sheet.rows.flatMap((row) => (row.number === null ? [] : [row.number]));
    const codes = sheet.rows.map((row) => row.code).filter(Boolean);
    const found =
      sheet.rows.length === 0
        ? []
        : await this.databases.db(market).listing.findMany({
            where: {
              sellerId: auth.userId,
              OR: [{ number: { in: numbers } }, { sellerCode: { in: codes } }],
            },
            select: SELECT,
          });
    const planned = planChanges(sheet.rows, await this.sheetListings(market, locale, found), {
      currency: config.currency,
      locale,
      maxPriceMinor: config.listing.maxPriceMinor,
      warnPercent: config.stores.bulkUpload.priceWarnPercent,
    });
    const outcomes = options.commit
      ? await this.apply(
          auth,
          locale,
          planned.filter((c) => c.issues.length === 0 && (options.large || !c.large)),
        )
      : new Map<PlannedChange, Outcome>();
    const money = (amountMinor: number | null) =>
      amountMinor === null ? null : { amountMinor, currency: config.currency };
    const undo = planned.flatMap((change) => undoRows(change, outcomes.get(change)));

    return {
      ignored: sheet.ignored,
      missing: sheet.missing.map(label),
      untouched: sheet.untouched,
      updated: [...outcomes.values()].filter(({ price, stock }) => price || stock).length,
      products: planned.map((change) => {
        const outcome = outcomes.get(change);
        return {
          line: change.line,
          listingId: change.listing?.id ?? null,
          number: change.number,
          code: change.code,
          title: change.title,
          status: change.listing?.status ?? null,
          prices: shortened(change).map(({ label: name, from, to }) => ({
            label: name,
            from: money(from),
            to: money(to)!,
          })),
          stocks: change.stocks.map(({ label: name, from, to }) => ({ label: name, from, to })),
          large: change.large,
          applied: outcome !== undefined && (outcome.price || outcome.stock),
          issues: [...change.issues, ...(outcome?.issue ? [outcome.issue] : [])].map((issue) => ({
            ...issue,
            column: label(issue.column),
          })),
        };
      }),
      /** Uygulanan değişiklikleri geri alan hazır dosya. */
      undo: undo.length > 0 ? this.workbook(market, locale, undo, 'undo') : null,
    };
  }

  // --- Uygulama ------------------------------------------------------------------------------

  private async apply(
    auth: AuthUser,
    locale: Locale,
    changes: readonly PlannedChange[],
  ): Promise<Map<PlannedChange, Outcome>> {
    const outcomes = new Map<PlannedChange, Outcome>();
    const queue = changes.values();
    const worker = async () => {
      for (const change of queue) outcomes.set(change, await this.applyOne(auth, locale, change));
    };
    await Promise.all(Array.from({ length: PARALLEL }, worker));
    return outcomes;
  }

  /** Önce stok: satılmış ürün yeniden açılmadan fiyatı değişmez. Biri olmazsa diğerleri sürer. */
  private async applyOne(
    auth: AuthUser,
    locale: Locale,
    { line, listing, pricing, stocks }: PlannedChange,
  ): Promise<Outcome> {
    let stockDone = false;
    try {
      if (stocks.length > 0) {
        await this.applyStock(auth, listing!, stocks);
        stockDone = true;
      }
      if (pricing) {
        const { priceMinor, extras } = pricing;
        await this.listings.update(auth, listing!.id, { priceMinor }, extras);
      }
      return { price: pricing !== null, stock: stockDone, issue: null };
    } catch (error) {
      if (!(error instanceof AppException)) throw error;
      return {
        price: false,
        stock: stockDone,
        issue: {
          line,
          column: stocks.length > 0 && !stockDone ? 'newStock' : 'newPrice',
          code: 'rejected',
          message: createTranslator(locale)(error.key, error.details.values),
        },
      };
    }
  }

  /** Yazılan adet, dosyadaki eski adet hâlâ geçerliyse uygulanır: arada satış olduysa reddedilir. */
  private async applyStock(
    auth: AuthUser,
    listing: SheetListing,
    stocks: PlannedChange['stocks'],
  ): Promise<void> {
    if (listing.variants.length === 0) {
      const [{ from, to }] = stocks as [ValueChange];
      await this.stocks.setStock(auth, listing.id, to, from);
      return;
    }
    const rows = await this.databases.db(auth.market).listingVariant.findMany({
      where: { listingId: listing.id },
      orderBy: { sortOrder: 'asc' },
    });
    const next = new Map(stocks.map((change) => [change.variantId, change.to]));
    await this.variants.save(auth, listing.id, {
      items: rows.map(({ id, size, color, stock, extraMinor }) => ({
        ...(size ? { size } : {}),
        ...(color ? { color } : {}),
        stock: next.get(id) ?? stock,
        extraMinor: Number(extraMinor),
      })),
      // Değişen seçeneklerde dosyadaki adet beklenir; ötekilerde az önce okunan.
      expected: Object.fromEntries(
        rows.map(({ id, stock }) => [
          id,
          stocks.find((change) => change.variantId === id)?.from ?? stock,
        ]),
      ),
    });
  }

  // --- Dosya ---------------------------------------------------------------------------------

  private workbook(
    market: Market,
    locale: Locale,
    rows: readonly SheetRow[],
    kind: 'products' | 'undo',
  ) {
    const t = createTranslator(locale);
    const column = (key: PriceColumn, rest: Omit<Column, 'header'>): Column => ({
      header: t(`listing.bulk.prices.columns.${key}`),
      ...rest,
    });
    const columns: Record<PriceColumn, Column> = {
      // Sayı biçimi binlik ayırır; ilan numarası düz yazılır.
      number: column('number', { type: 'text', width: 12 }),
      code: column('code', { type: 'text', width: 16 }),
      title: column('title', { type: 'text', width: 42 }),
      size: column('size', { type: 'text', width: 12 }),
      color: column('color', { type: 'text', width: 12 }),
      currentPrice: column('currentPrice', { type: 'money', width: 16 }),
      newPrice: column('newPrice', { type: 'money', width: 16, fill: true }),
      currentStock: column('currentStock', { type: 'integer', width: 14 }),
      newStock: column('newStock', { type: 'integer', width: 14, fill: true }),
      status: column('status', { type: 'text', width: 16 }),
    };
    const values = (row: SheetRow): Record<PriceColumn, CellValue> => ({
      number: row.listing.number,
      code: row.listing.code,
      title: row.listing.title,
      size: row.variant?.size[0] ?? null,
      color: row.variant?.color[0] ?? null,
      currentPrice: row.price,
      newPrice: row.newPrice,
      currentStock: row.stock,
      newStock: row.newStock,
      status: t(`listing.status.${row.listing.status}`),
    });
    const products: Sheet = {
      name: t('listing.bulk.sheets.products'),
      columns: PRICE_COLUMNS.map((key) => columns[key]),
      rows: rows.map((row) => {
        const cells = values(row);
        return PRICE_COLUMNS.map((key) => cells[key]);
      }),
    };
    const guide: Sheet = {
      name: t('listing.bulk.sheets.guide'),
      columns: [
        { header: t('listing.bulk.guide.column'), type: 'text', width: 28 },
        { header: t('listing.bulk.guide.rule'), type: 'text', width: 110 },
      ],
      rows: (['newPrice', 'currentStock', 'newStock', 'size'] as const).map((key) => [
        t(`listing.bulk.prices.columns.${key}`),
        t(`listing.bulk.prices.guide.${key}`),
      ]),
    };
    const file = buildXlsx([products, guide], {
      currencySymbol: currencySymbol(getMarketConfig(market).currency, locale),
    });
    return {
      name: `argus-${t(`listing.bulk.prices.files.${kind}`)}.xlsx`,
      file: Buffer.from(file).toString('base64'),
    };
  }

  private async sheetListings(
    market: Market,
    locale: Locale,
    rows: readonly Row[],
  ): Promise<SheetListing[]> {
    const config = getMarketConfig(market);
    const categories = [...new Set(rows.map((row) => row.categoryId))];
    const deposit = new Map(
      await Promise.all(
        categories.map(
          async (id) =>
            [
              id,
              isDepositCategory(config.deposit, await this.catalog.categoryKeys(market, id)),
            ] as const,
        ),
      ),
    );
    const names = await this.optionNames(market, locale, rows);
    const now = new Date();
    return rows.map((row) => {
      const digital = digitalDeliveryOf(row.category.listingType, row.attributes);
      const maxStock = digital
        ? digital === 'MANUAL'
          ? config.digital.maxStock
          : null
        : stockableListing(row, deposit.get(row.categoryId)!)
          ? config.stores.stock.max
          : null;
      return {
        id: row.id,
        number: row.number,
        code: row.sellerCode,
        title: row.title,
        status: row.status,
        priceMinor: row.priceMinor === null ? null : Number(row.priceMinor),
        stock: row.stock,
        maxStock,
        expired: row.expiresAt === null || row.expiresAt <= now,
        variants: row.variants.map(({ id, stock, extraMinor, size, color }) => ({
          id,
          stock,
          extraMinor: Number(extraMinor),
          size: names('size', size),
          color: names('color', color),
        })),
      };
    });
  }

  /** Beden ve renk değerinin adları: önce satıcının dilinde, sonra değer ve öteki diller. */
  private async optionNames(market: Market, locale: Locale, rows: readonly Row[]) {
    const variants = rows.flatMap((row) => row.variants);
    const wanted = new Map(
      VARIANT_AXES.map((axis) => [
        axis,
        [...new Set(variants.map((v) => v[axis]))].filter(Boolean),
      ]),
    );
    const order = [locale, ...LOCALES.filter((other) => other !== locale)];
    const labels = await Promise.all(
      order.map((each) => this.catalog.optionLabels(market, each, wanted)),
    );
    return (axis: VariantAxis, value: string): readonly string[] =>
      value === '' ? [''] : [...labels.map((map) => map.get(axis)?.get(value) ?? value), value];
  }

  private async assertStore({ market, userId }: AuthUser): Promise<void> {
    if (await hasActiveStore(this.databases.db(market), userId, new Date())) return;
    throw new AppException('listing.errors.bulkStoreOnly', HttpStatus.CONFLICT);
  }
}

/** Bütün bedenler aynı fiyattan aynı fiyata geçiyorsa önizlemede tek satır yeter. */
function shortened({ listing, prices }: PlannedChange): readonly ValueChange[] {
  const [first] = prices;
  const alike =
    first !== undefined &&
    prices.length === listing?.variants.length &&
    prices.every(({ from, to }) => from === first.from && to === first.to);
  return alike ? [{ ...first, label: '' }] : prices;
}

/** Uygulanan değişikliğin tersi: güncel değer dolu, yeni değer eski değerdir. */
function undoRows(change: PlannedChange, outcome: Outcome | undefined): SheetRow[] {
  const { listing, prices, stocks } = change;
  if (!listing || !outcome) return [];
  const byVariant = (changes: readonly ValueChange[]) =>
    new Map(changes.map((value) => [value.variantId, value]));
  const priced = byVariant(outcome.price ? prices : []);
  const stocked = byVariant(outcome.stock ? stocks : []);
  return (listing.variants.length > 0 ? listing.variants : [null]).flatMap((variant) => {
    const price = priced.get(variant?.id ?? null);
    const stock = stocked.get(variant?.id ?? null);
    const newPrice = price?.from ?? null;
    const newStock = stock?.from ?? null;
    if (newPrice === null && newStock === null) return [];
    return [
      {
        listing,
        variant,
        price: price ? price.to : priceNow(listing, variant),
        newPrice,
        stock: stock ? stock.to : null,
        newStock,
      },
    ];
  });
}
