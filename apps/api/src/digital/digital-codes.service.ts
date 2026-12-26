import { getMarketConfig, type DigitalConfig } from '@argus/config';
import type { MessageKey } from '@argus/i18n';
import { decodeId, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { UUID } from '../catalog/catalog.service.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type {
  DigitalCodeStatus,
  DigitalDelivery,
  ListingStatus,
} from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { reopenListing } from './code-stock.js';
import { DigitalCrypto } from './digital-crypto.service.js';
import { codeHint, parseCodes } from './codes-parser.js';

const PAGE = 50;
/**
 * Kod yüklenebilen ilan durumları (süresi dolmuş veya reddedilmiş ilana değil). Stoku biten
 * ilan "satıldı" olur (ADR-0038); yeni kod yüklenince yeniden yayına girer.
 */
const OPEN: readonly ListingStatus[] = [
  'DRAFT',
  'PENDING_REVIEW',
  'ACTIVE',
  'PASSIVE',
  'RESERVED',
  'SOLD',
];
const STATUSES: readonly DigitalCodeStatus[] = ['AVAILABLE', 'RESERVED', 'SOLD'];

const fail = (key: MessageKey, status = HttpStatus.CONFLICT, values?: Record<string, number>) =>
  new AppException(key, status, values ? { values } : {});
const notFound = () => new AppException('listing.errors.notFound', HttpStatus.NOT_FOUND);
const orderNotFound = () => new AppException('payment.errors.orderNotFound', HttpStatus.NOT_FOUND);

/** Satıcı listesindeki kod: düz metin asla dönmez. */
export interface CodeView {
  readonly id: string;
  readonly hint: string;
  readonly status: DigitalCodeStatus;
  readonly createdAt: string;
  readonly soldAt: string | null;
}

export interface UploadResult {
  readonly lines: number;
  readonly added: number;
  readonly duplicates: number;
  readonly invalid: number;
  readonly stock: StockSummary;
}

export type StockSummary = Readonly<Record<'available' | 'reserved' | 'sold', number>>;

/** Alıcıya gösterilen teslim edilmiş kodlar. */
export interface RevealedCodes {
  readonly codes: readonly { readonly code: string; readonly hint: string }[];
  /** İlk gösterim (satıcı da görür); bu istek ilkse şimdiki zaman. */
  readonly firstViewedAt: string;
}

/** Dijital ilanın teslim türü (kategori ve `deliveryType` özelliği); dijital değilse null. */
export function digitalDeliveryOf(
  listingType: string,
  attributes: unknown,
): DigitalDelivery | null {
  if (listingType !== 'DIGITAL') return null;
  const type = (attributes as Record<string, unknown> | null)?.deliveryType;
  if (type === 'instant') return 'INSTANT';
  if (type === 'manual') return 'MANUAL';
  return type === 'account' ? 'ACCOUNT' : null;
}

/** Hesabın kodla (kullanıcı adı ve parola listesi) satıldığı tür. */
const RANDOM_ACCOUNTS = 'digital.randomAccounts';

/**
 * Hesap satışı yasak oyun (market ayarı `digital.accountBannedGames`). `categoryKeys`: ilanın
 * kökten kategorisine anahtarlar.
 */
export function accountSaleBanned(
  digital: DigitalConfig,
  attributes: unknown,
  categoryKeys: readonly string[] = [],
): boolean {
  const values = attributes as Record<string, unknown> | null;
  if (values?.deliveryType !== 'account' && !categoryKeys.includes(RANDOM_ACCOUNTS)) return false;
  const game = values?.game;
  return typeof game === 'string' && digital.accountBannedGames.includes(game);
}

/** Anında teslimli dijital ilan: dijital kategori ve "anında otomatik teslim" özelliği. */
export const isInstantDigital = (listingType: string, attributes: unknown) =>
  digitalDeliveryOf(listingType, attributes) === 'INSTANT';

/**
 * Dijital kod deposu (Faz 6a, ADR-0037). Satıcı kodları toplu yükler; kodlar şifreli, kör
 * dizinle markette tekildir (aynı kod ikinci kez yüklenemez, dolayısıyla ikinci kez satılamaz).
 * Stok kullanılabilir kod sayısıdır.
 */
@Injectable()
export class DigitalCodesService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly crypto: DigitalCrypto,
    private readonly pii: PiiCrypto,
  ) {}

  async upload(auth: AuthUser, listingId: string, text: string): Promise<UploadResult> {
    const market = auth.market;
    const listing = await this.instantListing(auth, listingId);
    if (!OPEN.includes(listing.status)) throw fail('digital.errors.listingClosed');
    const max = getMarketConfig(market).digital.maxCodesPerUpload;
    const parsed = parseCodes(text);
    if (parsed.lines > max) {
      throw fail('digital.errors.tooManyLines', HttpStatus.UNPROCESSABLE_ENTITY, { max });
    }
    if (parsed.codes.length === 0) {
      throw fail('digital.errors.empty', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    const db = this.databases.db(market);
    const added = await db.$transaction(async (tx) => {
      const upload = await tx.digitalCodeUpload.create({
        data: {
          listingId: listing.id,
          sellerId: auth.userId,
          lines: parsed.lines,
          added: 0,
          duplicates: 0,
          invalid: parsed.invalid,
        },
      });
      // Daha önce (bu veya başka ilana) yüklenmiş kod kör dizin çakışmasıyla atlanır.
      const { count } = await tx.digitalCode.createMany({
        data: parsed.codes.map((code) => ({
          listingId: listing.id,
          sellerId: auth.userId,
          codeEnc: this.crypto.encrypt(market, `code:${listing.id}`, code),
          codeHash: this.pii.hash(market, 'digitalCode', code),
          hint: codeHint(code),
          uploadId: upload.id,
        })),
        skipDuplicates: true,
      });
      await tx.digitalCodeUpload.update({
        where: { id: upload.id },
        data: { added: count, duplicates: parsed.repeated + parsed.codes.length - count },
      });
      if (count > 0 && listing.status === 'SOLD') await reopenListing(tx, listing, auth.userId);
      return count;
    });
    return {
      lines: parsed.lines,
      added,
      duplicates: parsed.repeated + parsed.codes.length - added,
      invalid: parsed.invalid,
      stock: await this.stock(market, listing.id),
    };
  }

  async list(auth: AuthUser, listingId: string, status: unknown, cursor: unknown) {
    const listing = await this.instantListing(auth, listingId);
    const filter = STATUSES.find((s) => s === status);
    const rows = await this.databases.db(auth.market).digitalCode.findMany({
      where: { listingId: listing.id, ...(filter ? { status: filter } : {}) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: PAGE + 1,
      ...(typeof cursor === 'string' && UUID.test(cursor)
        ? { cursor: { id: cursor }, skip: 1 }
        : {}),
    });
    const page = rows.slice(0, PAGE);
    return {
      items: page.map((c): CodeView => ({
        id: c.id,
        hint: c.hint,
        status: c.status,
        createdAt: c.createdAt.toISOString(),
        soldAt: c.soldAt?.toISOString() ?? null,
      })),
      nextCursor: rows.length > PAGE ? (page.at(-1)?.id ?? null) : null,
      stock: await this.stock(auth.market, listing.id),
    };
  }

  /** Satılmamış kodu siler (yanlış yükleme). Satılmış veya ayrılmış kod silinemez. */
  async remove(auth: AuthUser, listingId: string, codeId: string): Promise<StockSummary> {
    const listing = await this.instantListing(auth, listingId);
    const db = this.databases.db(auth.market);
    const code = UUID.test(codeId)
      ? await db.digitalCode.findUnique({ where: { id: codeId } })
      : null;
    if (code?.listingId !== listing.id) {
      throw fail('digital.errors.codeNotFound', HttpStatus.NOT_FOUND);
    }
    const { count } = await db.digitalCode.deleteMany({
      where: { id: code.id, status: 'AVAILABLE' },
    });
    if (count === 0) throw fail('digital.errors.codeNotAvailable');
    return this.stock(auth.market, listing.id);
  }

  /**
   * Teslim edilmiş kodları alıcıya gösterir (Faz 6b, ADR-0038). Kodlar her zaman görülebilir;
   * her gösterim zaman, IP ve cihazla kaydedilir (uyuşmazlıkta kanıt), ilk gösterim siparişe
   * yazılır. Satıcı ve diğer kullanıcılar için sipariş "bulunamadı".
   */
  async reveal(
    auth: AuthUser,
    publicId: string,
    meta: RequestMeta,
    now = new Date(),
  ): Promise<RevealedCodes> {
    const market = auth.market;
    const decoded = decodeId(publicId);
    if (!decoded || decoded.market !== market) throw orderNotFound();
    const db = this.databases.db(market);
    const order = await db.order.findUnique({ where: { id: decoded.uuid } });
    if (order?.buyerId !== auth.userId) throw orderNotFound();
    if (order.fulfillment !== 'DIGITAL' || !order.deliveredAt) {
      throw fail('digital.errors.notDelivered');
    }
    const rows = await db.digitalCode.findMany({
      where: { orderId: order.id, status: 'SOLD' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    await db.$transaction(async (tx) => {
      await tx.digitalCodeView.create({
        data: {
          orderId: order.id,
          userId: auth.userId,
          ip: meta.ip,
          userAgent: meta.userAgent ?? null,
        },
      });
      await tx.order.updateMany({
        where: { id: order.id, codesViewedAt: null },
        data: { codesViewedAt: now },
      });
    });
    return {
      codes: rows.map((c) => ({
        code: this.crypto.decrypt(market, `code:${c.listingId}`, c.codeEnc),
        hint: c.hint,
      })),
      firstViewedAt: (order.codesViewedAt ?? now).toISOString(),
    };
  }

  async stock(market: Market, listingId: string): Promise<StockSummary> {
    const groups = await this.databases.db(market).digitalCode.groupBy({
      by: ['status'],
      where: { listingId },
      _count: { _all: true },
    });
    const count = (status: DigitalCodeStatus) =>
      groups.find((g) => g.status === status)?._count._all ?? 0;
    return { available: count('AVAILABLE'), reserved: count('RESERVED'), sold: count('SOLD') };
  }

  /** Satıcının anında teslimli dijital ilanı; başkasınınki "bulunamadı". */
  private async instantListing(auth: AuthUser, listingId: string) {
    const db = this.databases.db(auth.market);
    const listing = UUID.test(listingId)
      ? await db.listing.findUnique({ where: { id: listingId } })
      : null;
    if (listing?.sellerId !== auth.userId) throw notFound();
    const category = await db.category.findUnique({
      where: { id: listing.categoryId },
      select: { listingType: true },
    });
    if (!isInstantDigital(category?.listingType ?? '', listing.attributes)) {
      throw fail('digital.errors.notInstant');
    }
    return listing;
  }
}
