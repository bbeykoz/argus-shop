import { decodeId, encodeId, SERVER_EVENTS, type Market } from '@argus/types';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import type {
  Order,
  OrderChatSide,
  OrderMessage,
  OrderStatus,
  Prisma,
} from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { normalizeText } from '../listings/listing-rules.js';
import { MessagingFraudService } from '../messaging/messaging-fraud.service.js';
import { MESSAGE_MAX } from '../messaging/messaging.schemas.js';
import { OrderNotifier } from '../orders/order-notifier.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

export const ORDER_CHAT_PAGE = 50;

/** Sohbete yeni ileti yazılabilen durumlar: devir sürerken ve onay/itiraz süresinde. */
export const CHAT_OPEN_STATUSES: readonly OrderStatus[] = ['PAID', 'DELIVERED', 'REFUND_REQUESTED'];

/** Sistem iletileri (metinleri `digital.chat.system.*`). */
export type ChatSystemCode =
  | 'supportJoined'
  | 'supportLeft'
  | 'accountSubmitted'
  | 'accountUpdated'
  | 'mediationVerified'
  | 'mediationRejected';

/** Sohbeti okuyan veya yazan taraf. */
export interface ChatViewer {
  readonly side: OrderChatSide;
  readonly market: Market;
  readonly userId: string;
}

type Tx = Prisma.TransactionClient;

export const chatOpen = (order: Pick<Order, 'mediated' | 'status'>) =>
  order.mediated && CHAT_OPEN_STATUSES.includes(order.status);

/** İletinin görünümü; `mine` okuyanın kendi iletisi. Silinmiş hesabın metni gösterilmez. */
export function chatMessageView(market: Market, row: OrderMessage, viewer: ChatViewer) {
  return {
    id: encodeId(market, row.id),
    side: row.side,
    mine:
      row.side === viewer.side &&
      row.authorId === viewer.userId &&
      row.authorMarket === viewer.market,
    body: row.redactedAt ? null : row.body,
    systemCode: row.systemCode,
    warnings: row.warnings,
    redacted: row.redactedAt !== null,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Aracılı hesap devrinin üçlü sohbeti (Faz 6e, ADR-0041): alıcı, satıcı ve siparişi üstlenen
 * destek görevlisi. İletiler siparişin marketinde; dolandırıcılık tarayıcısı (IBAN, telefon, dış
 * bağlantı) uyarıları iletiyle saklanır. Yeni ileti üç tarafa gerçek zamanlı duyurulur; destek
 * görevlisinin iletisi alıcı ve satıcıya bildirim de üretir (çevrimdışı olabilirler).
 */
@Injectable()
export class OrderChatService {
  private readonly logger = new Logger(OrderChatService.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly fraud: MessagingFraudService,
    private readonly realtime: RealtimePublisher,
    private readonly notifier: OrderNotifier,
  ) {}

  /** İletiler en yeniden eskiye; `before` imleci bir önceki sayfanın son iletisi. */
  async list(market: Market, order: Order, viewer: ChatViewer, before?: string) {
    if (!order.mediated) throw notMediated();
    const db = this.databases.db(market);
    let cursor: { createdAt: Date; id: string } | null = null;
    if (before !== undefined) {
      const decoded = decodeId(before);
      cursor =
        decoded?.market === market
          ? await db.orderMessage.findFirst({
              where: { id: decoded.uuid, orderId: order.id },
              select: { id: true, createdAt: true },
            })
          : null;
      if (!cursor) {
        throw new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
          fields: [{ field: 'before', code: 'invalid' }],
        });
      }
    }
    const rows = await db.orderMessage.findMany({
      where: {
        orderId: order.id,
        ...(cursor
          ? {
              OR: [
                { createdAt: { lt: cursor.createdAt } },
                { createdAt: cursor.createdAt, id: { lt: cursor.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: ORDER_CHAT_PAGE + 1,
    });
    const page = rows.slice(0, ORDER_CHAT_PAGE);
    const last = page.at(-1);
    return {
      open: chatOpen(order),
      items: page.map((row) => chatMessageView(market, row, viewer)),
      nextBefore: rows.length > ORDER_CHAT_PAGE && last ? encodeId(market, last.id) : null,
    };
  }

  /** Metin iletisi (taraf denetimi çağıranda: alıcı, satıcı veya üstlenen görevli). */
  async post(market: Market, order: Order, viewer: ChatViewer, raw: string) {
    if (!order.mediated) throw notMediated();
    if (!chatOpen(order)) throw new AppException('digital.errors.chatClosed', HttpStatus.CONFLICT);
    const body = normalizeText(raw);
    if (body.length === 0 || body.length > MESSAGE_MAX) {
      throw new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'text', code: body.length === 0 ? 'too_small' : 'too_big' }],
      });
    }
    const row = await this.databases.db(market).orderMessage.create({
      data: {
        orderId: order.id,
        side: viewer.side,
        authorId: viewer.userId,
        authorMarket: viewer.market,
        body,
        warnings: this.fraud.scan(body),
      },
    });
    this.publish(market, order, row);
    if (viewer.side === 'SUPPORT') {
      // Bildirim hatası iletiyi geri almaz.
      await this.notifier.chatMessage(market, order, ['buyer', 'seller']).catch((error) => {
        this.logger.error(`Sipariş sohbeti bildirimi oluşturulamadı: ${String(error)}`);
      });
    }
    return chatMessageView(market, row, viewer);
  }

  /**
   * Sistem iletisi. `tx` verilirse o işlemde yazılır; yayını çağıran işlem kaydedildikten sonra
   * `publish` ile yapar.
   */
  system(market: Market, orderId: string, code: ChatSystemCode, tx?: Tx) {
    const client = tx ?? this.databases.db(market);
    return client.orderMessage.create({ data: { orderId, systemCode: code } });
  }

  /** Sistem iletisini yazar ve yayınlar (işlem dışında). */
  async announce(market: Market, order: Order, code: ChatSystemCode) {
    const row = await this.system(market, order.id, code);
    this.publish(market, order, row);
  }

  /** Yeni iletiyi sohbetin taraflarının bütün bağlantılarına duyurur (kendi bakışlarıyla). */
  publish(market: Market, order: Order, row: OrderMessage) {
    const orderId = encodeId(market, order.id);
    for (const viewer of participants(market, order)) {
      this.realtime.toUser(encodeId(viewer.market, viewer.userId), SERVER_EVENTS.orderMessage, {
        orderId,
        message: chatMessageView(market, row, viewer),
      });
    }
  }
}

/** Sohbetin tarafları: alıcı ve satıcı siparişin marketinde; görevli kendi marketinde. */
export function participants(market: Market, order: Order): ChatViewer[] {
  const result: ChatViewer[] = [
    { side: 'BUYER', market, userId: order.buyerId },
    { side: 'SELLER', market, userId: order.sellerId },
  ];
  if (order.supportId && order.supportMarket) {
    result.push({ side: 'SUPPORT', market: order.supportMarket, userId: order.supportId });
  }
  return result;
}

const notMediated = () => new AppException('digital.errors.notMediated', HttpStatus.CONFLICT);
