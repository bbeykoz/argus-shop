import type { NotificationType } from '@argus/config';
import { encodeId, type Currency, type Market } from '@argus/types';
import { Injectable } from '@nestjs/common';
import type { Order, OrderActor, Withdrawal } from '../generated/prisma/client.js';
import type {
  OrderNotificationData,
  WithdrawalNotificationData,
} from '../notifications/notification-render.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { OrderEvent } from './order-machine.js';

type Party = 'buyer' | 'seller';

interface Notice {
  readonly type: NotificationType;
  /** Alıcılar; `counterpart` işlemi yapmayan taraftır (sistem olayında iki taraf). */
  readonly to: readonly Party[] | 'counterpart';
}

/**
 * Hangi olayda kime hangi bildirim gider (Faz 5g, ADR-0036). Ödemenin süresinin dolması
 * bildirim üretmez: satıcı siparişi hiç görmemişti, alıcı ödeme sayfasından ayrıldı.
 */
export const ORDER_NOTICES: Partial<Record<OrderEvent, Notice>> = {
  paid: { type: 'orderPaid', to: ['seller'] },
  shipped: { type: 'orderShipped', to: ['buyer'] },
  delivered: { type: 'orderDelivered', to: ['buyer'] },
  approved: { type: 'orderCompleted', to: ['seller'] },
  autoApproved: { type: 'orderCompleted', to: ['seller'] },
  handedOver: { type: 'orderCompleted', to: ['seller'] },
  codCollected: { type: 'orderCompleted', to: ['seller'] },
  issueReported: { type: 'orderIssueReported', to: ['seller'] },
  cancelledBySeller: { type: 'orderCancelled', to: 'counterpart' },
  cancelledByBuyer: { type: 'orderCancelled', to: 'counterpart' },
  autoRefunded: { type: 'orderCancelled', to: 'counterpart' },
  codRefused: { type: 'orderCancelled', to: ['seller'] },
  codCancelledBySeller: { type: 'orderCancelled', to: 'counterpart' },
  codCancelledByBuyer: { type: 'orderCancelled', to: 'counterpart' },
  codExpired: { type: 'orderCancelled', to: 'counterpart' },
};

/** Olayın bildirim alıcıları (taraf listesi). */
export function recipientsOf(event: OrderEvent, actor: OrderActor): Party[] {
  const notice = ORDER_NOTICES[event];
  if (!notice) return [];
  if (notice.to !== 'counterpart') return [...notice.to];
  if (actor === 'BUYER') return ['seller'];
  if (actor === 'SELLER') return ['buyer'];
  return ['buyer', 'seller'];
}

/** Bildirimdeki tutar: alıcıya ödediği, satıcıya kazancı. */
export function orderNotificationData(
  market: Market,
  order: Order,
  party: Party,
  hours?: number,
): OrderNotificationData {
  return {
    orderId: encodeId(market, order.id),
    listingTitle: order.listingTitle,
    amount: {
      amountMinor: Number(party === 'buyer' ? order.buyerTotalMinor : order.sellerNetMinor),
      currency: order.currency as Currency,
    },
    ...(hours === undefined ? {} : { hours }),
  };
}

/**
 * Sipariş ve cüzdan bildirimleri. Durum geçişi kaydedildikten sonra, işlem dışında çağrılır;
 * bildirim hatası siparişi bozmaz (`notifySafely`).
 */
@Injectable()
export class OrderNotifier {
  constructor(private readonly notifications: NotificationsService) {}

  async transition(market: Market, order: Order, event: OrderEvent, actor: OrderActor) {
    const notice = ORDER_NOTICES[event];
    if (!notice) return;
    for (const party of recipientsOf(event, actor)) {
      await this.send(market, order, party, notice.type);
    }
  }

  /** Kapıda ödemeli sipariş açıldı: satıcı kargolamalı. */
  codPlaced(market: Market, order: Order) {
    return this.send(market, order, 'seller', 'orderCodPlaced');
  }

  /** Süre dolmadan hatırlatma: kargolama satıcıya, onay alıcıya. */
  reminder(market: Market, order: Order, kind: 'ship' | 'approve', hours: number) {
    return kind === 'ship'
      ? this.send(market, order, 'seller', 'shipDeadlineSoon', hours)
      : this.send(market, order, 'buyer', 'approveDeadlineSoon', hours);
  }

  withdrawal(market: Market, w: Withdrawal, outcome: 'paid' | 'returned') {
    const data: WithdrawalNotificationData = {
      withdrawalId: encodeId(market, w.id),
      amount: { amountMinor: Number(w.amountMinor), currency: w.currency as Currency },
    };
    return this.notifications.notifySafely(
      { market, userId: w.userId },
      { type: outcome === 'paid' ? 'withdrawalPaid' : 'withdrawalRejected', data },
    );
  }

  private send(market: Market, order: Order, party: Party, type: NotificationType, hours?: number) {
    return this.notifications.notifySafely(
      { market, userId: party === 'buyer' ? order.buyerId : order.sellerId },
      { type, data: orderNotificationData(market, order, party, hours) },
    );
  }
}
