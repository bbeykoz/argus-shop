import { getMarketConfig, type NotificationType } from '@argus/config';
import { encodeId, type Currency, type Market } from '@argus/types';
import { Injectable } from '@nestjs/common';
import type { Order, OrderActor, Withdrawal } from '../generated/prisma/client.js';
import type {
  OrderNotificationData,
  WithdrawalNotificationData,
} from '../notifications/notification-render.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ORDER_RULES, type OrderEvent } from './order-machine.js';

type Party = 'buyer' | 'seller';

interface Notice {
  readonly type: NotificationType;
  /** Alıcılar; `counterpart` işlemi yapmayan taraftır (sistem olayında iki taraf). */
  readonly to: readonly Party[] | 'counterpart';
  /** Yalnızca bu siparişlerde (ör. anında teslimli dijitalde satıcı ödemeyle değil teslimle). */
  readonly when?: (order: Order) => boolean;
}

/**
 * Hangi olayda kime hangi bildirim gider (Faz 5g, ADR-0036). Ödemenin süresinin dolması
 * bildirim üretmez: satıcı siparişi hiç görmemişti, alıcı ödeme sayfasından ayrıldı.
 */
export const ORDER_NOTICES: Partial<Record<OrderEvent, Notice | readonly Notice[]>> = {
  // Anında teslimli kodlarda satıcının yapacağı iş yok: teslimle birlikte "satıldı" alır.
  paid: [
    {
      type: 'orderPaid',
      to: ['seller'],
      when: (o) => o.digitalDelivery !== 'INSTANT' && o.fulfillment !== 'DEPOSIT',
    },
    // Kapora (Faz 8h): satıcı noter/tapu randevusunu girmeli.
    { type: 'depositPaid', to: ['seller'], when: (o) => o.fulfillment === 'DEPOSIT' },
  ],
  shipped: { type: 'orderShipped', to: ['buyer'] },
  delivered: { type: 'orderDelivered', to: ['buyer'] },
  manualDelivered: { type: 'orderDelivered', to: ['buyer'] },
  accountDelivered: { type: 'orderDelivered', to: ['buyer'] },
  // Aracılı devirde bilgiler alıcıya destek doğrulayınca açılır (ADR-0041).
  mediationVerified: { type: 'orderDelivered', to: ['buyer'] },
  mediationRejected: { type: 'orderCancelled', to: ['buyer', 'seller'] },
  digitalDelivered: [
    { type: 'digitalCodesReady', to: ['buyer'] },
    { type: 'digitalSold', to: ['seller'] },
  ],
  approved: { type: 'orderCompleted', to: ['seller'] },
  autoApproved: { type: 'orderCompleted', to: ['seller'] },
  handedOver: { type: 'orderCompleted', to: ['seller'] },
  codCollected: { type: 'orderCompleted', to: ['seller'] },
  issueReported: { type: 'orderIssueReported', to: ['seller'] },
  // Uyuşmazlık (Faz 7a, ADR-0044). İade kargolu kabul geçiş değildir: `disputeAccepted`.
  disputeEscalated: { type: 'disputeEscalated', to: ['buyer'] },
  disputeRefunded: { type: 'disputeRefunded', to: 'counterpart' },
  disputeWithdrawn: { type: 'orderCompleted', to: ['seller'] },
  // Hakem kararı uygulandı (Faz 7c, ADR-0046); tam iade `disputeRefunded`.
  disputeSettled: { type: 'disputeSettled', to: ['buyer', 'seller'] },
  disputeRejected: [
    { type: 'disputeRejected', to: ['buyer'] },
    { type: 'orderCompleted', to: ['seller'] },
  ],
  recoveryRefunded: { type: 'disputeRefunded', to: ['buyer', 'seller'] },
  recoverySettled: { type: 'disputeSettled', to: ['buyer', 'seller'] },
  // Dolandırıcılık incelemesinde ret (Faz 7d, ADR-0047): alıcıya iade, satıcıya gerekçesiz bilgi.
  riskRejected: { type: 'riskRejected', to: ['buyer', 'seller'] },
  returnExpired: [
    { type: 'disputeReturnExpired', to: ['buyer'] },
    { type: 'orderCompleted', to: ['seller'] },
  ],
  cancelledBySeller: { type: 'orderCancelled', to: 'counterpart' },
  cancelledByBuyer: { type: 'orderCancelled', to: 'counterpart' },
  autoRefunded: { type: 'orderCancelled', to: 'counterpart' },
  codRefused: { type: 'orderCancelled', to: ['seller'] },
  codCancelledBySeller: { type: 'orderCancelled', to: 'counterpart' },
  codCancelledByBuyer: { type: 'orderCancelled', to: 'counterpart' },
  codExpired: { type: 'orderCancelled', to: 'counterpart' },
  // Kapora: randevu saati geçti, alıcı onaylar veya sorun bildirir; alıcı vazgeçti.
  appointmentPassed: { type: 'depositDue', to: ['buyer'] },
  depositForfeited: { type: 'depositForfeited', to: ['seller'] },
  // Taraflardan birinin hesabı askıya alındı (Faz 7e); ikisine de iptal bildirimi.
  penaltyCancelled: { type: 'orderCancelled', to: ['buyer', 'seller'] },
};

const noticesOf = (event: OrderEvent): readonly Notice[] => {
  const notice = ORDER_NOTICES[event];
  if (!notice) return [];
  return Array.isArray(notice) ? notice : [notice as Notice];
};

/** Bildirimin alıcıları (taraf listesi); `counterpart` işlemi yapana göre çözülür. */
export function recipientsOf(notice: Notice, actor: OrderActor): Party[] {
  if (notice.to !== 'counterpart') return [...notice.to];
  if (actor === 'BUYER') return ['seller'];
  if (actor === 'SELLER') return ['buyer'];
  return ['buyer', 'seller'];
}

/** Geçişle yeni tamamlanan sipariş (hesap geri almada satıcı lehine karar eski siparişte gelir). */
const JUST_COMPLETED_MS = 10 * 60_000;

/**
 * Satıcıyı değerlendirme çağrısı (Faz 8i, ADR-0061): sipariş alıcının onayı dışında tamamlandı
 * (otomatik onay, kapıda tahsilat, uyuşmazlık sonu). Alıcı kendisi onayladıysa yorum kartı
 * zaten açık olan sipariş sayfasında; kaporadan vazgeçen alıcı yorum yazamaz.
 */
export function reviewRequested(
  market: Market,
  order: Order,
  event: OrderEvent,
  actor: OrderActor,
  now = new Date(),
): boolean {
  const rule = ORDER_RULES[event];
  return (
    actor !== 'BUYER' &&
    event !== 'depositForfeited' &&
    // Tamamlanmış siparişteki sonraki kararlar (hesap geri alma) yeniden çağırmaz.
    rule.to === 'COMPLETED' &&
    !rule.from.includes('COMPLETED') &&
    order.status === 'COMPLETED' &&
    order.completedAt !== null &&
    now.getTime() - order.completedAt.getTime() < JUST_COMPLETED_MS &&
    getMarketConfig(market).reviews.enabled
  );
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
    ...(order.fulfillment === 'DIGITAL' || order.quantity > 1 ? { quantity: order.quantity } : {}),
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
    for (const notice of noticesOf(event)) {
      if (notice.when && !notice.when(order)) continue;
      for (const party of recipientsOf(notice, actor)) {
        await this.send(market, order, party, notice.type);
      }
    }
    if (reviewRequested(market, order, event, actor)) {
      await this.send(market, order, 'buyer', 'reviewRequest');
    }
  }

  /** Kapıda ödemeli sipariş açıldı: satıcı kargolamalı. */
  codPlaced(market: Market, order: Order) {
    return this.send(market, order, 'seller', 'orderCodPlaced');
  }

  /**
   * Süre dolmadan hatırlatma: kargolama satıcıya, onay alıcıya, kapora randevusu iki tarafa.
   */
  async reminder(
    market: Market,
    order: Order,
    kind: 'ship' | 'approve' | 'appointment',
    hours: number,
  ) {
    if (kind === 'ship') return this.send(market, order, 'seller', 'shipDeadlineSoon', hours);
    if (kind === 'approve') return this.send(market, order, 'buyer', 'approveDeadlineSoon', hours);
    for (const party of ['buyer', 'seller'] as const) {
      await this.send(market, order, party, 'depositAppointmentSoon', hours);
    }
  }

  /** Satıcı kapora randevusunu girdi veya değiştirdi. */
  appointmentSet(market: Market, order: Order) {
    return this.send(market, order, 'buyer', 'depositAppointment');
  }

  /** Satıcı uyuşmazlığı kabul etti; ürün iade kargosuyla dönecek (para henüz emanette). */
  disputeAccepted(market: Market, order: Order) {
    return this.send(market, order, 'buyer', 'disputeAccepted');
  }

  /** İade kargolama süresi dolmak üzere: alıcı ürünü kargoya vermeli. */
  returnReminder(market: Market, order: Order, hours: number) {
    return this.send(market, order, 'buyer', 'disputeReturnSoon', hours);
  }

  /** İade satıcıya teslim edildi: kontrol süresi başladı. */
  returnDelivered(market: Market, order: Order, hours: number) {
    return this.send(market, order, 'seller', 'disputeReturnDelivered', hours);
  }

  /** Hakem karar verdi: iki tarafa (gerekçe sipariş sayfasında, itiraz süresi). */
  async disputeDecided(market: Market, order: Order, hours: number) {
    for (const party of ['buyer', 'seller'] as const) {
      await this.send(market, order, party, 'disputeDecided', hours);
    }
  }

  /** Karşı taraf hakem kararına itiraz etti. */
  disputeAppealed(market: Market, order: Order, party: Party) {
    return this.send(market, order, party, 'disputeAppealed');
  }

  /** Hesap satışında alıcı hesabın geri alındığını bildirdi: kazanç bekletiliyor. */
  recoveryReported(market: Market, order: Order) {
    return this.send(market, order, 'seller', 'orderIssueReported');
  }

  /** Sipariş tamamlandı ama kazanç güvenlik incelemesinde (sinyaller söylenmez). */
  riskHeld(market: Market, order: Order) {
    return this.send(market, order, 'seller', 'riskHeld');
  }

  /** Güvenlik incelemesi onaylandı: kazanç satıcıya geçti veya tamamlanınca geçecek. */
  riskCleared(market: Market, order: Order) {
    return this.send(market, order, 'seller', 'riskCleared');
  }

  /** Aracılı siparişin sohbetinde destek görevlisinden ileti (taraflar çevrimdışı olabilir). */
  async chatMessage(market: Market, order: Order, parties: readonly Party[]) {
    for (const party of parties) await this.send(market, order, party, 'orderChatMessage');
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
