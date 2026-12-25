import { randomUUID } from 'node:crypto';
import { getMarketConfig, isDepositCategory } from '@argus/config';
import type { MessageKey } from '@argus/i18n';
import type { Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CatalogService, UUID } from '../catalog/catalog.service.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { Listing, ListingStatus, Order } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { orderSummary } from '../orders/order-view.js';
import { OrderTransitions } from '../orders/order-transitions.service.js';
import { OrdersService } from '../orders/orders.service.js';
import { StorageService } from '../storage/storage.service.js';
import { hasActiveStore, stockableListing } from '../stores/store-stock.js';
import { reopenListing } from './code-stock.js';
import { digitalDeliveryOf } from './digital-codes.service.js';

/** Teslim kanıtı ekran görüntüsü türleri. */
export const PROOF_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
/** Kanıt görselinin imzalı indirme adresi süresi (saniye). */
const PROOF_URL_TTL = 600;
/** Stok girilebilen ilan durumları (süresi dolmuş veya reddedilmiş ilana değil). */
const STOCK_OPEN: readonly ListingStatus[] = [
  'DRAFT',
  'PENDING_REVIEW',
  'ACTIVE',
  'PASSIVE',
  'SOLD',
];

const fail = (key: MessageKey, status = HttpStatus.CONFLICT) => new AppException(key, status);
const invalid = (field: string, code = 'invalid_value') =>
  new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
    fields: [{ field, code }],
  });

/** Kanıt dosyalarının özel öneki: sipariş başına, herkese kapalı. */
export const proofPrefix = (market: Market, orderId: string) =>
  `orders/${market.toLowerCase()}/${orderId}/proofs/`;

export interface DeliveryInput {
  readonly note: string;
  readonly proofKeys: readonly string[];
}

/**
 * Elle teslimli dijital ürün (Faz 6c, ADR-0039): satıcının stoku, alıcının teslim bilgisi,
 * satıcının teslim notu ve isteğe bağlı ekran görüntüleri. Teslimden sonra alıcı 24 saat
 * içinde onaylar veya sorun bildirir; teslim edilmezse alıcı 1 saat sonra iptal edebilir,
 * 24 saatte otomatik iade (zamanlayıcı).
 */
@Injectable()
export class DigitalDeliveryService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly orders: OrdersService,
    private readonly catalog: CatalogService,
    private readonly transitions: OrderTransitions,
    private readonly storage: StorageService,
    private readonly pii: PiiCrypto,
  ) {}

  /**
   * Satıcının girdiği stok: elle teslimli dijital ilan veya mağazanın kargolu ürünü (ADR-0101).
   * Rezerve edilmiş tek ürüne girilemez. Stoku bitip satılan ilan yeni stokla yeniden yayına girer.
   * Açık siparişlerin ayırdığı adetler sayaçta değildir (sipariş açılınca düşmüştü). `expected`
   * satıcının formda gördüğü sayıdır: bu arada satış olduysa üzerine yazılmaz (aşırı satış olmaz).
   * Mağazası biten satıcı var olan stoğu yalnızca azaltabilir.
   */
  async setStock(auth: AuthUser, listingId: string, stock: number, expected?: number | null) {
    const market = auth.market;
    const db = this.databases.db(market);
    const listing = UUID.test(listingId)
      ? await db.listing.findUnique({ where: { id: listingId } })
      : null;
    if (listing?.sellerId !== auth.userId) {
      throw new AppException('listing.errors.notFound', HttpStatus.NOT_FOUND);
    }
    const category = await db.category.findUnique({
      where: { id: listing.categoryId },
      select: { listingType: true },
    });
    const config = getMarketConfig(market);
    const delivery = digitalDeliveryOf(category?.listingType ?? '', listing.attributes);
    if (delivery && delivery !== 'MANUAL') throw fail('digital.errors.notManual');
    if (!delivery && !(await this.stockable(market, listing, stock))) {
      throw fail('listing.errors.stockStoreOnly');
    }
    if (!STOCK_OPEN.includes(listing.status)) throw fail('listing.errors.invalidTransition');
    if (stock > (delivery ? config.digital.maxStock : config.stores.stock.max)) {
      throw invalid('stock', 'too_big');
    }
    // Satılmış ilan stokla yeniden açılırken de yalnızca mağaza kategorisi kuralı geçerli (ADR-0102).
    if (
      !delivery &&
      stock > 0 &&
      listing.status === 'SOLD' &&
      (await this.catalog.isStoreOnly(market, listing.categoryId)) &&
      !(await hasActiveStore(db, listing.sellerId, new Date()))
    ) {
      throw fail('listing.errors.categoryStoreOnly');
    }
    await db.$transaction(async (tx) => {
      // Bu arada tek ürün olarak ayrıldıysa stok yazılmaz: açık siparişin rezervasyonu bozulmaz.
      const { count } = await tx.listing.updateMany({
        where: {
          id: listing.id,
          status: { in: [...STOCK_OPEN] },
          ...(expected === undefined ? {} : { stock: expected }),
        },
        data: { stock },
      });
      if (count === 0) {
        const current = await tx.listing.findUnique({
          where: { id: listing.id },
          select: { status: true },
        });
        const open = current && STOCK_OPEN.includes(current.status);
        throw fail(open ? 'listing.errors.stockChanged' : 'listing.errors.invalidTransition');
      }
      if (stock > 0 && listing.status === 'SOLD') await reopenListing(tx, listing, auth.userId);
    });
    return { stock };
  }

  /**
   * Etkin mağazanın kargolu ve güvenli ödemeli fiziksel ürünü (kapora kategorileri hariç).
   * Mağaza kapandıysa eldeki stok yalnızca azaltılır.
   */
  private async stockable(market: Market, listing: Listing, stock: number): Promise<boolean> {
    const keys = await this.catalog.categoryKeys(market, listing.categoryId);
    if (!stockableListing(listing, isDepositCategory(getMarketConfig(market).deposit, keys))) {
      return false;
    }
    if (listing.stock !== null && stock < listing.stock) return true;
    return hasActiveStore(this.databases.db(market), listing.sellerId, new Date());
  }

  /** Kanıt ekran görüntüsü için süreli, imzalı yükleme adresi (yalnızca teslim bekleyen satıcı). */
  async createProofUpload(auth: AuthUser, publicId: string, contentType: string, size: number) {
    const order = await this.pending(auth, publicId);
    const rules = getMarketConfig(auth.market).digital.proofs;
    if (!(PROOF_CONTENT_TYPES as readonly string[]).includes(contentType)) {
      throw invalid('contentType');
    }
    if (size <= 0 || size > rules.maxBytes) throw invalid('size', 'too_big');
    const key = `${proofPrefix(auth.market, order.id)}${randomUUID()}`;
    return this.storage.createUpload(key, contentType, size);
  }

  /** Satıcı teslim eder: not zorunlu, ekran görüntüleri isteğe bağlı (proje sahibinin kararı). */
  async deliver(
    auth: AuthUser,
    publicId: string,
    input: DeliveryInput,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const market = auth.market;
    const order = await this.pending(auth, publicId);
    const rules = getMarketConfig(market).digital.proofs;
    const keys = [...new Set(input.proofKeys)];
    if (keys.length > rules.max) throw invalid('proofKeys', 'too_big');
    const prefix = proofPrefix(market, order.id);
    for (const key of keys) {
      if (!key.startsWith(prefix) || !UUID.test(key.slice(prefix.length))) {
        throw invalid('proofKeys');
      }
      const object = await this.storage.head(key);
      if (
        !object ||
        !(PROOF_CONTENT_TYPES as readonly string[]).includes(object.contentType) ||
        object.size > rules.maxBytes
      ) {
        throw fail('digital.errors.proofMissing', HttpStatus.UNPROCESSABLE_ENTITY);
      }
    }
    const { order: updated } = await this.transitions.apply(market, order.id, 'manualDelivered', {
      actor: 'SELLER',
      actorId: auth.userId,
      meta,
      now,
      metadata: { proofs: keys.length },
      data: { deliveryNoteEnc: this.pii.encrypt(market, input.note), deliveryProofKeys: keys },
    });
    return orderSummary(market, updated, 'seller', now);
  }

  /**
   * Teslim bilgileri iki tarafa: alıcının teslim bilgisi, satıcının notu ve kanıt görsellerinin
   * süreli adresleri. Satıcı siparişi ödemeden önce görmez (`locate`).
   */
  async details(auth: AuthUser, publicId: string) {
    const { order, role } = await this.orders.locate(auth, publicId);
    if (order.fulfillment !== 'DIGITAL' || order.digitalDelivery !== 'MANUAL') {
      throw fail('digital.errors.notManual');
    }
    const decrypt = (value: string | null) => (value ? this.pii.decrypt(auth.market, value) : null);
    return {
      role,
      buyerNote: decrypt(order.buyerNoteEnc),
      note: decrypt(order.deliveryNoteEnc),
      proofs: await Promise.all(
        order.deliveryProofKeys.map(async (key) => ({
          url: await this.storage.createDownload(key, PROOF_URL_TTL),
        })),
      ),
      deliveredAt: order.deliveredAt?.toISOString() ?? null,
    };
  }

  /** Teslim bekleyen (ödenmiş, elle teslimli) siparişin satıcısı; değilse hata. */
  private async pending(auth: AuthUser, publicId: string): Promise<Order> {
    const { order, role } = await this.orders.locate(auth, publicId);
    if (role !== 'seller') {
      throw new AppException('payment.errors.orderNotFound', HttpStatus.NOT_FOUND);
    }
    if (
      order.fulfillment !== 'DIGITAL' ||
      order.digitalDelivery !== 'MANUAL' ||
      order.status !== 'PAID'
    ) {
      throw fail('payment.errors.invalidTransition');
    }
    return order;
  }
}
