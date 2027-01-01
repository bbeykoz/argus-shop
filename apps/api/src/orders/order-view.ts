import type { OrderQuote } from '@argus/config';
import { encodeId, type Market, type OrderAction } from '@argus/types';
import type { Order, OrderActor } from '../generated/prisma/client.js';
import { ORDER_EVENTS, ORDER_RULES, riskPending, type OrderEvent } from './order-machine.js';

export type OrderRole = 'buyer' | 'seller';

const money = (amountMinor: bigint, currency: string) => ({
  amountMinor: Number(amountMinor),
  currency,
});
const iso = (value: Date | null) => value?.toISOString() ?? null;

type UserEvent = OrderEvent & OrderAction;

/** Uç noktadan tetiklenebilen olaylar (sistem ve kuruluş olayları hariç). */
const USER_EVENTS: readonly UserEvent[] = [
  'approved',
  'cancelledByBuyer',
  'cancelledBySeller',
  'issueReported',
  'codCancelledByBuyer',
  'codCancelledBySeller',
  'depositForfeited',
];
const isUserEvent = (event: OrderEvent): event is UserEvent =>
  (USER_EVENTS as readonly OrderEvent[]).includes(event);

/**
 * Kullanıcının şu anda yapabileceği işlemler: durum makinesiyle aynı kurallar (rol, durum,
 * teslim şekli, zaman koşulu). `pay` ödenmemiş siparişte alıcıya; `ship` kargolanacak siparişte
 * satıcıya; `handoverCode` / `handover` elden teslimde.
 */
export function orderActions(order: Order, role: OrderRole, now: Date): OrderAction[] {
  const actor: OrderActor = role === 'buyer' ? 'BUYER' : 'SELLER';
  const actions: OrderAction[] = [];
  if (role === 'buyer' && order.status === 'PENDING_PAYMENT' && order.paymentDeadline > now) {
    actions.push('pay');
    // Sepetin siparişinden tek tek değil, sepetin tamamından vazgeçilir (ADR-0100).
    if (!order.checkoutGroupId) actions.push('abandon');
  }
  const shippable =
    (order.status === 'PAID' && order.fulfillment === 'SHIPPING') ||
    (order.status === 'AWAITING_SHIPMENT' && order.fulfillment === 'CASH_ON_DELIVERY');
  if (role === 'seller' && shippable) actions.push('ship');
  // Elden teslim: satıcı kodu gösterir, alıcı okutur (ADR-0033).
  if (order.status === 'PAID' && order.fulfillment === 'PICKUP') {
    actions.push(role === 'seller' ? 'handoverCode' : 'handover');
  }
  // Kapora (ADR-0060): satıcı randevu saati gelene kadar randevu girer veya değiştirir.
  if (
    role === 'seller' &&
    order.status === 'PAID' &&
    order.fulfillment === 'DEPOSIT' &&
    (!order.appointmentAt || order.appointmentAt > now)
  ) {
    actions.push('appointment');
  }
  // Elle teslimli dijital: satıcı not ve isteğe bağlı ekran görüntüsüyle teslim eder.
  if (
    role === 'seller' &&
    order.status === 'PAID' &&
    order.fulfillment === 'DIGITAL' &&
    order.digitalDelivery === 'MANUAL'
  ) {
    actions.push('deliver');
  }
  // Hesap devri (ADR-0040): satıcı bilgileri iletir; alıcı görür, kontrol listesini onaylar,
  // bekleme süresinde geri alma bildirebilir.
  if (order.digitalDelivery === 'ACCOUNT') {
    if (role === 'seller' && order.status === 'PAID') actions.push('deliverAccount');
    // Aracılı devirde üçlü sohbet (ADR-0041).
    if (order.mediated) actions.push('chat');
    if (role === 'buyer' && order.deliveredAt) actions.push('account');
    if (role === 'buyer' && order.status === 'DELIVERED' && !order.checklistConfirmedAt) {
      actions.push('checklist');
    }
    if (
      role === 'buyer' &&
      order.status === 'COMPLETED' &&
      order.payoutReleaseAt &&
      order.payoutReleaseAt > now &&
      !order.payoutReleasedAt &&
      !order.payoutHeldAt
    ) {
      actions.push('recovery');
    }
  }
  // Teslim edilmiş kodlar alıcıya her zaman açık (ADR-0038).
  if (
    role === 'buyer' &&
    order.fulfillment === 'DIGITAL' &&
    order.digitalDelivery === 'INSTANT' &&
    order.deliveredAt
  ) {
    actions.push('codes');
  }
  for (const event of ORDER_EVENTS) {
    if (!isUserEvent(event)) continue;
    const rule = ORDER_RULES[event];
    if (!rule.actors.includes(actor) || !rule.from.includes(order.status)) continue;
    if (rule.fulfillments && !rule.fulfillments.includes(order.fulfillment)) continue;
    if (rule.guard?.(order, now)) continue;
    actions.push(event);
  }
  return actions;
}

/** Tutar dökümü (alt birim). */
export function orderAmounts(order: Order) {
  const c = order.currency;
  return {
    // Ödenen fiyat; ilk fiyat `item + discount + multiBuy` (ADR-0119, ADR-0144).
    item: money(order.itemMinor, c),
    discount: money(order.discountMinor, c),
    discountSource: order.discountSource,
    multiBuy: money(order.multiBuyMinor, c),
    shipping: money(order.shippingMinor, c),
    shippingPayer: order.shippingPayer,
    buyerServiceFee: money(order.buyerServiceFeeMinor, c),
    buyerTotal: money(order.buyerTotalMinor, c),
    sellerCommission: money(order.sellerCommissionMinor, c),
    sellerShipping: money(order.sellerShippingMinor, c),
    sellerNet: money(order.sellerNetMinor, c),
  };
}

export function quoteView(quote: OrderQuote) {
  return {
    item: quote.item,
    discount: quote.discount,
    discountSource: quote.discountSource,
    multiBuy: quote.multiBuy,
    shipping: quote.shipping,
    shippingPayer: quote.shippingPayer,
    buyerServiceFee: quote.buyerServiceFee,
    buyerTotal: quote.buyerTotal,
    sellerCommission: quote.sellerCommission,
    sellerShipping: quote.sellerShipping,
    sellerNet: quote.sellerNet,
  };
}

/** Liste ve ayrıntıda ortak sipariş görünümü. Kimlikler herkese açık biçimde. */
export function orderSummary(market: Market, order: Order, role: OrderRole, now: Date) {
  return {
    id: encodeId(market, order.id),
    role,
    // Sepetten birlikte ödenen sipariş (ADR-0100): ödeme grubun sayfasında yapılır.
    checkoutGroupId:
      role === 'buyer' && order.checkoutGroupId ? encodeId(market, order.checkoutGroupId) : null,
    // Kabul edilen teklifle açıldı (alıcıya): vazgeçilirse teklif yeniden kullanılamaz.
    fromOffer: role === 'buyer' && order.offerId !== null,
    status: order.status,
    fulfillment: order.fulfillment,
    quantity: order.quantity,
    digital: order.digitalDelivery
      ? {
          delivery: order.digitalDelivery,
          mediated: order.mediated,
          codesViewedAt: iso(order.codesViewedAt),
          checklistConfirmedAt: iso(order.checklistConfirmedAt),
          accountSubmittedAt: iso(order.accountSubmittedAt),
          mediationVerifiedAt: iso(order.mediationVerifiedAt),
          supportAssigned: order.supportId !== null,
          payout: order.payoutReleaseAt
            ? {
                releaseAt: iso(order.payoutReleaseAt),
                releasedAt: iso(order.payoutReleasedAt),
                heldAt: iso(order.payoutHeldAt),
              }
            : null,
        }
      : null,
    listing: { id: order.listingId, title: order.listingTitle },
    // Kapora randevusu (Faz 8h): noter veya tapu, yer notu; iki tarafa da gösterilir.
    appointment:
      order.fulfillment === 'DEPOSIT'
        ? {
            at: iso(order.appointmentAt),
            kind: order.appointmentKind,
            note: order.appointmentNote,
            changes: order.appointmentChanges,
          }
        : null,
    // Satıcıya: tamamlandı ama kazanç güvenlik incelemesinde (sinyaller gösterilmez; ADR-0047).
    payoutReview: role === 'seller' && order.status === 'COMPLETED' && riskPending(order),
    amounts: orderAmounts(order),
    deadlines: {
      payment: iso(order.paymentDeadline),
      ship: iso(order.shipDeadline),
      autoRefund: iso(order.autoRefundAt),
      approve: iso(order.approveDeadline),
    },
    paidAt: iso(order.paidAt),
    shippedAt: iso(order.shippedAt),
    deliveredAt: iso(order.deliveredAt),
    completedAt: iso(order.completedAt),
    cancelledAt: iso(order.cancelledAt),
    createdAt: order.createdAt.toISOString(),
    actions: orderActions(order, role, now),
  };
}
