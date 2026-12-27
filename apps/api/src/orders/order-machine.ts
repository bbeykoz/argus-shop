import type { DepositConfig, DigitalConfig, DisputesConfig, PaymentsConfig } from '@argus/config';
import type {
  Fulfillment,
  Order,
  OrderActor,
  OrderStatus,
  Prisma,
} from '../generated/prisma/client.js';
import { account, type LedgerLine } from '../ledger/ledger.js';
import { addBusinessDays, addDays, addHours, addMinutes } from './deadlines.js';

export const ORDER_EVENTS = [
  'paid',
  'paymentExpired',
  'paymentAbandoned',
  'sellerUnavailable',
  'shipped',
  'delivered',
  'digitalDelivered',
  'manualDelivered',
  'accountDelivered',
  'accountSubmitted',
  'mediationVerified',
  'mediationRejected',
  'approved',
  'autoApproved',
  'handedOver',
  'cancelledBySeller',
  'cancelledByBuyer',
  'autoRefunded',
  'issueReported',
  'disputeEscalated',
  'disputeRefunded',
  'disputeWithdrawn',
  'returnExpired',
  'disputeSettled',
  'disputeRejected',
  'recoveryRefunded',
  'recoverySettled',
  'riskRejected',
  'penaltyCancelled',
  'codCollected',
  'codRefused',
  'codCancelledBySeller',
  'codCancelledByBuyer',
  'codExpired',
  'appointmentPassed',
  'depositForfeited',
] as const;
export type OrderEvent = (typeof ORDER_EVENTS)[number];

export type GuardError =
  | 'payment.errors.notYet'
  | 'payment.errors.tooLate'
  | 'payment.errors.invalidTransition'
  | 'digital.errors.checklistRequired'
  | 'digital.errors.accountNotSubmitted';

export interface MachineContext {
  readonly now: Date;
  readonly payments: PaymentsConfig;
  readonly digital: DigitalConfig;
  readonly disputes: DisputesConfig;
  readonly deposit: DepositConfig;
  readonly timeZone: string;
  /** Resmî tatiller (yerel `YYYY-MM-DD`): kargolama süresi iş günüyle sayılır. */
  readonly holidays?: readonly string[];
}

interface Rule {
  readonly from: readonly OrderStatus[];
  readonly to: OrderStatus;
  readonly actors: readonly OrderActor[];
  readonly fulfillments?: readonly Fulfillment[];
  /** Zaman koşulu; uymazsa hata anahtarı. */
  readonly guard?: (order: Order, now: Date) => GuardError | null;
  /** Durumla birlikte yazılan alanlar (zaman damgaları, süreler). */
  readonly effects?: (order: Order, context: MachineContext) => Prisma.OrderUpdateManyMutationInput;
  /** Defter kaydı (para hareketi olan geçişler); kısmi iadede hakemin bölüşümüyle. */
  readonly ledger?: (order: Order, settlement?: SettlementSplit) => readonly LedgerLine[];
  /**
   * Kuruluşa verilecek komut (ADR-0031): bloke tutarı serbest bırak, iade et veya kısmi iadede
   * ikisi birden (`SETTLE`: alıcıya iade payı, satıcıya kalan; ADR-0046).
   */
  readonly command?: 'APPROVE' | 'REFUND' | 'SETTLE';
  /**
   * Rezerve ilanın sonu (ADR-0032): `sold` satıldı, `release` yeniden yayına (süresi geçtiyse
   * süresi doldu).
   */
  readonly listing?: 'sold' | 'release';
  /**
   * Dijital siparişin ayrılmış stoğunun sonu (ADR-0038/0039): `sell` alıcıya teslim (kodlar
   * satıldı; stok bittiyse ilan satıldı), `release` stoka geri döner (kodlar veya sayaç).
   */
  readonly stock?: 'sell' | 'release';
  /** Geçiş kaydedildikten sonra sistemin hemen uygulayacağı olay (ör. anında kod teslimi). */
  readonly next?: (order: Order) => OrderEvent | null;
}

const SHIPPED_FULFILLMENTS: readonly Fulfillment[] = ['SHIPPING', 'CASH_ON_DELIVERY'];
const COD: readonly Fulfillment[] = ['CASH_ON_DELIVERY'];
const DEPOSIT: readonly Fulfillment[] = ['DEPOSIT'];

const due = (deadline: Date | null, now: Date): GuardError | null =>
  deadline && now >= deadline ? null : 'payment.errors.notYet';

/** Defter satırlarının okuduğu sipariş alanları. */
export type OrderMoney = Pick<
  Order,
  | 'sellerId'
  | 'buyerTotalMinor'
  | 'buyerServiceFeeMinor'
  | 'shippingMinor'
  | 'sellerCommissionMinor'
  | 'sellerNetMinor'
>;

/** Alıcı ödemesi kuruluşta bloke: tahsilat hesabından emanete. */
export const holdLines = (o: OrderMoney): LedgerLine[] => [
  { account: account.buyerPayments, amountMinor: -o.buyerTotalMinor },
  { account: account.escrow, amountMinor: o.buyerTotalMinor },
];

/** Tamamlanma: emanetten satıcı bakiyesine, komisyona ve kargoya. */
export const releaseLines = (o: OrderMoney): LedgerLine[] => [
  { account: account.escrow, amountMinor: -o.buyerTotalMinor },
  { account: account.sellerAvailable(o.sellerId), amountMinor: o.sellerNetMinor },
  { account: account.commission, amountMinor: o.sellerCommissionMinor + o.buyerServiceFeeMinor },
  { account: account.shipping, amountMinor: o.shippingMinor },
];

/** İade: emanetten alıcıya (kuruluş kartına iade eder). */
const refundLines = (o: Order): LedgerLine[] => [
  { account: account.escrow, amountMinor: -o.buyerTotalMinor },
  { account: account.refunds, amountMinor: o.buyerTotalMinor },
];

/**
 * Kapıda ödeme tahsil edildi (`COD_COURIER`, ADR-0033): alıcı nakdi kuryeye öder, kurye kargo
 * ücretini (alıcıdansa) alır, kalanını satıcıya aktarır. Nakit platformdan geçmez; komisyon
 * satıcının platform cüzdanından alınır (eksiye düşebilir, sonraki satışlardan mahsup).
 */
export const codLines = (o: Order): LedgerLine[] => {
  const buyerShipping = o.shippingMinor - o.sellerShippingMinor;
  const fees = o.sellerCommissionMinor + o.buyerServiceFeeMinor;
  return [
    { account: account.buyerPayments, amountMinor: -o.buyerTotalMinor },
    { account: account.shipping, amountMinor: buyerShipping },
    { account: account.codCourier, amountMinor: o.buyerTotalMinor - buyerShipping },
    { account: account.commission, amountMinor: fees },
    { account: account.sellerAvailable(o.sellerId), amountMinor: -fees },
  ];
};

/** Hakemin kısmi iade kararı (Faz 7c, ADR-0046). */
export interface Settlement {
  /** Alıcıya iade edilecek brüt tutar. */
  readonly refundMinor: bigint;
  /** Alıcının ödediği iade kargo bedelleri: brüt iadeden düşülür, kargo hesabına gider. */
  readonly buyerShippingMinor: bigint;
}

/** Emanetteki tutarın kısmi iadede bölüşümü; toplamı alıcının ödediği tutardır. */
export interface SettlementSplit {
  readonly buyer: bigint;
  readonly shipping: bigint;
  readonly commission: bigint;
  readonly seller: bigint;
}

/**
 * Kısmi iade bölüşümü (proje sahibinin kararı, 10.12.2026): kalan tutardan önce gidiş kargosu
 * ödenir; komisyon ve hizmet bedeli kargodan sonra kalan tutara oranla alınır; geri kalanı
 * satıcının. İade kargo bedelleri alıcının iadesinden düşülür. Geçersiz kararda null (iade sıfır
 * veya kargo bedelinden az, ya da kalan tutar gidiş kargosunu karşılamıyor).
 */
export function splitSettlement(o: Order, s: Settlement): SettlementSplit | null {
  const total = o.buyerTotalMinor;
  const goods = total - o.shippingMinor;
  const base = total - s.refundMinor - o.shippingMinor;
  if (s.refundMinor <= 0n || s.buyerShippingMinor < 0n || s.refundMinor < s.buyerShippingMinor) {
    return null;
  }
  if (base < 0n || s.refundMinor >= total) return null;
  const fees = o.sellerCommissionMinor + o.buyerServiceFeeMinor;
  // Yarım yukarı yuvarlama; hizmet bedeli ve komisyon kargo dışı tutarı aşamaz, satıcı eksiye düşmez.
  const commission = goods === 0n ? 0n : (2n * fees * base + goods) / (2n * goods);
  return {
    buyer: s.refundMinor - s.buyerShippingMinor,
    shipping: o.shippingMinor + s.buyerShippingMinor,
    commission,
    seller: base - commission,
  };
}

const settlementLines = (o: Order, split?: SettlementSplit): LedgerLine[] => {
  if (!split) throw new RangeError(`Kısmi iade bölüşümü yok: ${o.id}`);
  return [
    { account: account.escrow, amountMinor: -o.buyerTotalMinor },
    { account: account.refunds, amountMinor: split.buyer },
    { account: account.shipping, amountMinor: split.shipping },
    { account: account.commission, amountMinor: split.commission },
    { account: account.sellerAvailable(o.sellerId), amountMinor: split.seller },
  ];
};

const completed = (_o: Order, c: MachineContext) => ({ completedAt: c.now });
/** Teslimden sonra onay süresi: hesap devri, dijital veya fiziksel (market ayarı). */
const approveHours = (o: Order, { approveHours: hours }: PaymentsConfig['timers']) =>
  o.digitalDelivery === 'ACCOUNT'
    ? hours.account
    : o.fulfillment === 'DIGITAL'
      ? hours.digital
      : hours.physical;

/** Teslim (kaporada randevu saati geçti): onay süresi başlar. */
const deliveredAt = (o: Order, { now, payments, deposit }: MachineContext) => ({
  deliveredAt: now,
  approveDeadline: addHours(
    now,
    o.fulfillment === 'DEPOSIT' ? deposit.releaseHours : approveHours(o, payments.timers),
  ),
});

/**
 * Hesap satışında satıcının kazancı tamamlanınca hemen bırakılmaz: market ayarındaki gün kadar
 * emanette bekler (hesabın geri alınmasına karşı, ADR-0040). Bekleme yoksa null.
 */
export function payoutHoldUntil(o: Order, { now, digital }: MachineContext): Date | null {
  if (o.digitalDelivery !== 'ACCOUNT' || digital.accountPayoutHoldDays === 0) return null;
  return addDays(now, digital.accountPayoutHoldDays);
}
const refunded = (_o: Order, c: MachineContext) => ({ cancelledAt: c.now });
/** Hesap satışında alıcının geri alma bildirimiyle bekletilen, henüz dağıtılmamış kazanç. */
export const payoutHeld = (o: Order) => o.payoutHeldAt !== null && o.payoutReleasedAt === null;
/** Dolandırıcılık skoru yüksek, RISK görevlisi henüz incelemedi (Faz 7d, ADR-0047). */
export const riskPending = (o: Pick<Order, 'riskHoldAt' | 'riskReviewedAt'>) =>
  Boolean(o.riskHoldAt) && !o.riskReviewedAt;
/** Tamamlanmış ama kazancı henüz dağıtılmamış (bekletilen) sipariş. */
const payoutDeferred = (o: Order) => o.payoutReleaseAt !== null && o.payoutReleasedAt === null;
/** Hesap devri siparişi; `mediated` verilirse aracılık modu da uymalı. */
const accountTransfer = (o: Order, mediated: boolean) =>
  o.digitalDelivery === 'ACCOUNT' && o.mediated === mediated;

/** Uyuşmazlık açılabilen teslim şekilleri: parası emanette olanlar (Faz 7a, ADR-0044). */
export const DISPUTABLE_FULFILLMENTS: readonly Fulfillment[] = ['SHIPPING', 'DIGITAL', 'DEPOSIT'];

/**
 * Sipariş durum makinesi (ADR-0030). Tabloda olmayan geçiş reddedilir. Uyuşmazlık (Faz 7,
 * ADR-0044): `issueReported` açar; satıcı kabul ederse veya süre dolarsa `disputeRefunded`,
 * itiraz ederse `disputeEscalated` (hakem), alıcı geri çekerse `disputeWithdrawn` (onay).
 */
export const ORDER_RULES: Record<OrderEvent, Rule> = {
  paid: {
    from: ['PENDING_PAYMENT'],
    to: 'PAID',
    actors: ['PROVIDER', 'SYSTEM'],
    effects: (o, { now, payments, digital, deposit, timeZone, holidays }) => {
      // Kaporada satıcı süre içinde noter/tapu randevusu girmezse kapora alıcıya iade edilir.
      if (o.fulfillment === 'DEPOSIT') {
        return { paidAt: now, autoRefundAt: addDays(now, deposit.appointmentDays) };
      }
      // Dijitalde teslim süresi dakikayla; aşılırsa alıcı iptal eder, sonra otomatik iade.
      if (o.fulfillment === 'DIGITAL') {
        return {
          paidAt: now,
          shipDeadline: addMinutes(now, digital.deliveryMinutes),
          autoRefundAt: addHours(now, digital.autoRefundHours),
        };
      }
      if (o.fulfillment === 'PICKUP') {
        return { paidAt: now, autoRefundAt: addDays(now, payments.timers.pickupRefundDays) };
      }
      if (!SHIPPED_FULFILLMENTS.includes(o.fulfillment)) return { paidAt: now };
      const { shipBusinessDays, shipGraceHours, autoRefundDays } = payments.timers;
      const shipDeadline = addHours(
        addBusinessDays(now, shipBusinessDays, timeZone, holidays),
        shipGraceHours,
      );
      return { paidAt: now, shipDeadline, autoRefundAt: addDays(shipDeadline, autoRefundDays) };
    },
    ledger: holdLines,
    // Anında teslimli kodlar ödeme kaydedilir kaydedilmez alıcıya geçer (< 5 sn).
    next: (o) =>
      o.fulfillment === 'DIGITAL' && o.digitalDelivery === 'INSTANT' ? 'digitalDelivered' : null,
  },
  paymentExpired: {
    from: ['PENDING_PAYMENT'],
    to: 'CANCELLED',
    actors: ['SYSTEM'],
    guard: (o, now) => due(o.paymentDeadline, now),
    effects: (_o, { now }) => ({ cancelledAt: now }),
    listing: 'release',
    stock: 'release',
  },
  /** Alıcı ödemeden vazgeçti: sepetin siparişi (ADR-0100). Para yok, satıcıya bildirim gitmez. */
  paymentAbandoned: {
    from: ['PENDING_PAYMENT'],
    to: 'CANCELLED',
    actors: ['BUYER'],
    effects: (_o, { now }) => ({ cancelledAt: now }),
    listing: 'release',
    stock: 'release',
  },
  /**
   * Sepette satıcının kuruluş kaydı kapandı (giydirme d5, ADR-0103): yalnızca onun siparişi ayrılır,
   * kalanlar ödenebilir. Para yok; ürün sepette nedeniyle görünür.
   */
  sellerUnavailable: {
    from: ['PENDING_PAYMENT'],
    to: 'CANCELLED',
    actors: ['SYSTEM'],
    effects: (_o, { now }) => ({ cancelledAt: now }),
    listing: 'release',
    stock: 'release',
  },
  shipped: {
    from: ['PAID', 'AWAITING_SHIPMENT'],
    to: 'SHIPPED',
    actors: ['SELLER', 'SYSTEM'],
    fulfillments: SHIPPED_FULFILLMENTS,
    // Kargo teslim bildirmezse alıcı bu andan sonra "ürün gelmedi" diyebilir (emanetli kargo).
    effects: (o, { now, disputes }) => ({
      shippedAt: now,
      ...(o.fulfillment === 'SHIPPING'
        ? { notArrivedAt: addDays(now, disputes.notArrivedAfterDays) }
        : {}),
    }),
  },
  delivered: {
    from: ['SHIPPED'],
    to: 'DELIVERED',
    actors: ['PROVIDER', 'SYSTEM', 'STAFF'],
    // Kapıda ödemede teslim = tahsilat (`codCollected`); dijitalde `digitalDelivered`.
    fulfillments: ['SHIPPING'],
    effects: deliveredAt,
  },
  digitalDelivered: {
    from: ['PAID'],
    to: 'DELIVERED',
    actors: ['SYSTEM'],
    fulfillments: ['DIGITAL'],
    effects: deliveredAt,
    stock: 'sell',
  },
  // Elle teslim (Faz 6c, ADR-0039): satıcı teslim notu ve isteğe bağlı ekran görüntüsüyle.
  // Süre (1 saat) geçse de alıcı iptal edene veya otomatik iade olana kadar teslim edebilir.
  manualDelivered: {
    from: ['PAID'],
    to: 'DELIVERED',
    actors: ['SELLER'],
    fulfillments: ['DIGITAL'],
    guard: (o) => (o.digitalDelivery === 'MANUAL' ? null : 'payment.errors.invalidTransition'),
    effects: deliveredAt,
    stock: 'sell',
  },
  // Hesap devri (Faz 6d, ADR-0040): satıcı hesap bilgilerini şifreli iletir.
  accountDelivered: {
    from: ['PAID'],
    to: 'DELIVERED',
    actors: ['SELLER'],
    fulfillments: ['DIGITAL'],
    guard: (o) => (accountTransfer(o, false) ? null : 'payment.errors.invalidTransition'),
    effects: deliveredAt,
    stock: 'sell',
  },
  // Aracılı devir (Faz 6e, ADR-0041): satıcı bilgileri iletir, sipariş PAID kalır; destek
  // görevlisi doğrulayana kadar alıcı iptal edemez, süre dolarsa otomatik iade.
  accountSubmitted: {
    from: ['PAID'],
    to: 'PAID',
    actors: ['SELLER'],
    fulfillments: ['DIGITAL'],
    guard: (o) =>
      accountTransfer(o, true) && !o.accountSubmittedAt ? null : 'payment.errors.invalidTransition',
    effects: (_o, { now, digital }) => ({
      accountSubmittedAt: now,
      shipDeadline: null,
      autoRefundAt: addHours(now, digital.mediationVerifyHours),
    }),
  },
  // Destek görevlisi hesabı doğruladı: bilgiler alıcıya açılır, onay süresi başlar.
  mediationVerified: {
    from: ['PAID'],
    to: 'DELIVERED',
    actors: ['STAFF'],
    fulfillments: ['DIGITAL'],
    guard: (o) =>
      accountTransfer(o, true) && o.accountSubmittedAt
        ? null
        : 'digital.errors.accountNotSubmitted',
    effects: (o, c) => ({ ...deliveredAt(o, c), mediationVerifiedAt: c.now }),
    stock: 'sell',
  },
  // Destek görevlisi hesabı reddetti (bilgiler yanlış, hesap ilandakinden farklı): iade.
  mediationRejected: {
    from: ['PAID'],
    to: 'REFUNDED',
    actors: ['STAFF'],
    fulfillments: ['DIGITAL'],
    guard: (o) => (accountTransfer(o, true) ? null : 'payment.errors.invalidTransition'),
    effects: refunded,
    ledger: refundLines,
    command: 'REFUND',
    listing: 'release',
    stock: 'release',
  },
  approved: {
    from: ['DELIVERED'],
    to: 'COMPLETED',
    actors: ['BUYER'],
    // Hesap devrinde alıcı güvenlik kontrol listesini (şifre, e-posta, 2FA) onaylamadan onaylamaz.
    guard: (o) =>
      o.digitalDelivery === 'ACCOUNT' && !o.checklistConfirmedAt
        ? 'digital.errors.checklistRequired'
        : null,
    effects: completed,
    ledger: releaseLines,
    command: 'APPROVE',
    listing: 'sold',
  },
  autoApproved: {
    from: ['DELIVERED'],
    to: 'COMPLETED',
    actors: ['SYSTEM'],
    guard: (o, now) => due(o.approveDeadline, now),
    effects: completed,
    ledger: releaseLines,
    command: 'APPROVE',
    listing: 'sold',
  },
  handedOver: {
    from: ['PAID'],
    to: 'COMPLETED',
    actors: ['BUYER'],
    fulfillments: ['PICKUP'],
    effects: completed,
    ledger: releaseLines,
    command: 'APPROVE',
    listing: 'sold',
  },
  cancelledBySeller: {
    from: ['PAID'],
    to: 'REFUNDED',
    actors: ['SELLER'],
    effects: refunded,
    ledger: refundLines,
    command: 'REFUND',
    listing: 'release',
    stock: 'release',
  },
  cancelledByBuyer: {
    from: ['PAID'],
    to: 'REFUNDED',
    actors: ['BUYER'],
    // Kargolu siparişte alıcı ancak kargolama süresi aşılınca iptal eder; elden teslimde her zaman.
    // Kaporada alıcının vazgeçmesi iade değil, `depositForfeited` (kapora satıcıya geçer).
    guard: (o, now) =>
      o.fulfillment === 'DEPOSIT'
        ? 'payment.errors.invalidTransition'
        : o.fulfillment === 'PICKUP'
          ? null
          : due(o.shipDeadline, now),
    effects: refunded,
    ledger: refundLines,
    command: 'REFUND',
    listing: 'release',
    stock: 'release',
  },
  autoRefunded: {
    from: ['PAID'],
    to: 'REFUNDED',
    actors: ['SYSTEM'],
    guard: (o, now) => due(o.autoRefundAt, now),
    effects: refunded,
    ledger: refundLines,
    command: 'REFUND',
    listing: 'release',
    stock: 'release',
  },
  // Uyuşmazlık açılır: teslimden sonra onay süresinde, kargo teslim bildirmediyse
  // `notArrivedAt`ten sonra. Onay süresi durur, para emanette kalır.
  issueReported: {
    from: ['DELIVERED', 'SHIPPED'],
    to: 'REFUND_REQUESTED',
    actors: ['BUYER'],
    fulfillments: DISPUTABLE_FULFILLMENTS,
    guard: (o, now) =>
      o.status === 'SHIPPED'
        ? due(o.notArrivedAt, now)
        : o.approveDeadline && now >= o.approveDeadline
          ? 'payment.errors.tooLate'
          : null,
  },
  // Satıcı itiraz etti: hakem inceler (Faz 7c).
  disputeEscalated: {
    from: ['REFUND_REQUESTED'],
    to: 'DISPUTED',
    actors: ['SELLER', 'SYSTEM'],
    fulfillments: DISPUTABLE_FULFILLMENTS,
  },
  // Talep kabul (satıcı, süre dolunca sistem, hakem kararı): tam iade. Teslim edilen dijital
  // kodlar stoka dönmez; fiziksel ilan yeniden yayına alınır.
  disputeRefunded: {
    from: ['REFUND_REQUESTED', 'DISPUTED'],
    to: 'REFUNDED',
    actors: ['SELLER', 'SYSTEM', 'STAFF'],
    fulfillments: DISPUTABLE_FULFILLMENTS,
    effects: refunded,
    ledger: refundLines,
    command: 'REFUND',
    listing: 'release',
  },
  // Alıcı talebi geri çekti: sipariş onaylanmış sayılır.
  disputeWithdrawn: {
    from: ['REFUND_REQUESTED', 'DISPUTED'],
    to: 'COMPLETED',
    actors: ['BUYER'],
    fulfillments: DISPUTABLE_FULFILLMENTS,
    effects: completed,
    ledger: releaseLines,
    command: 'APPROVE',
    listing: 'sold',
  },
  // --- Hakem kararı (Faz 7c, ADR-0046). Tam iade `disputeRefunded` (STAFF/SYSTEM). ---------
  // Kısmi iade: emanet hakemin bölüşümüyle dağıtılır; sipariş tamamlanır.
  disputeSettled: {
    from: ['DISPUTED'],
    to: 'COMPLETED',
    actors: ['STAFF', 'SYSTEM'],
    fulfillments: DISPUTABLE_FULFILLMENTS,
    effects: completed,
    ledger: settlementLines,
    command: 'SETTLE',
    listing: 'sold',
  },
  // Satıcı lehine: sipariş onaylanmış sayılır.
  disputeRejected: {
    from: ['DISPUTED'],
    to: 'COMPLETED',
    actors: ['STAFF', 'SYSTEM'],
    fulfillments: DISPUTABLE_FULFILLMENTS,
    effects: completed,
    ledger: releaseLines,
    command: 'APPROVE',
    listing: 'sold',
  },
  // Hesap geri alındı (kazanç bekletiliyor, ADR-0040): hakem tam veya kısmi iade verir. Satıcı
  // lehine kararda geçiş yok; bekletme kalkar, kazanç bırakma taramasıyla geçer.
  recoveryRefunded: {
    from: ['COMPLETED'],
    to: 'REFUNDED',
    actors: ['STAFF', 'SYSTEM'],
    fulfillments: ['DIGITAL'],
    guard: (o) => (payoutHeld(o) ? null : 'payment.errors.invalidTransition'),
    effects: refunded,
    ledger: refundLines,
    command: 'REFUND',
  },
  recoverySettled: {
    from: ['COMPLETED'],
    to: 'COMPLETED',
    actors: ['STAFF', 'SYSTEM'],
    fulfillments: ['DIGITAL'],
    guard: (o) => (payoutHeld(o) ? null : 'payment.errors.invalidTransition'),
    // Kazanç bu kayıtla dağıtıldı: bırakma taraması bir daha dağıtmaz.
    effects: (_o, { now }) => ({ payoutReleasedAt: now }),
    ledger: settlementLines,
    command: 'SETTLE',
  },
  // RISK görevlisi dolandırıcılık şüphesini doğruladı (proje sahibinin kararı, 10.12.2026,
  // ADR-0047): alıcıya tam iade. Uyuşmazlık açıkken uygulanmaz (karar hakemde); tamamlanmış
  // siparişte yalnızca kazanç henüz dağıtılmamışsa.
  riskRejected: {
    from: ['PAID', 'SHIPPED', 'DELIVERED', 'COMPLETED'],
    to: 'REFUNDED',
    actors: ['STAFF'],
    guard: (o) =>
      o.status !== 'COMPLETED' || payoutDeferred(o) ? null : 'payment.errors.invalidTransition',
    effects: refunded,
    ledger: refundLines,
    command: 'REFUND',
  },
  // Satıcı iade istedi, alıcı süresinde kargoya vermedi: satıcı lehine kapanır (proje sahibinin
  // kararı, 10.12.2026, ADR-0045). Ürün alıcıda kalır; satıcının kusuru değildir.
  returnExpired: {
    from: ['REFUND_REQUESTED'],
    to: 'COMPLETED',
    actors: ['SYSTEM'],
    fulfillments: ['SHIPPING'],
    effects: completed,
    ledger: releaseLines,
    command: 'APPROVE',
    listing: 'sold',
  },
  // --- Kapıda ödeme + kontrol (Faz 5d, ADR-0033) -------------------------------------------
  codCollected: {
    from: ['SHIPPED'],
    to: 'COMPLETED',
    actors: ['PROVIDER', 'SYSTEM'],
    fulfillments: COD,
    // Alıcı ürünü kurye ofisinde kontrol edip ödedi: teslim ve onay aynı anda.
    effects: (_o, { now }) => ({ deliveredAt: now, completedAt: now }),
    ledger: codLines,
    listing: 'sold',
  },
  codRefused: {
    from: ['SHIPPED'],
    to: 'CANCELLED',
    actors: ['PROVIDER', 'SYSTEM'],
    fulfillments: COD,
    // Geri dönüş kargosunu satıcı öder (proje sahibinin kararı, 09.12.2026); defter kaydı yok.
    effects: (_o, { now }) => ({ cancelledAt: now, codRefusedAt: now }),
    listing: 'release',
  },
  codCancelledBySeller: {
    from: ['AWAITING_SHIPMENT'],
    to: 'CANCELLED',
    actors: ['SELLER'],
    fulfillments: COD,
    effects: (_o, { now }) => ({ cancelledAt: now }),
    listing: 'release',
  },
  codCancelledByBuyer: {
    from: ['AWAITING_SHIPMENT'],
    to: 'CANCELLED',
    actors: ['BUYER'],
    fulfillments: COD,
    // Satıcı kargolama süresini aşınca.
    guard: (o, now) => due(o.shipDeadline, now),
    effects: (_o, { now }) => ({ cancelledAt: now }),
    listing: 'release',
  },
  /**
   * Askıya alınan veya kapatılan hesabın ödenmemiş siparişi (Faz 7e, ADR-0048): ödeme bekleyen ve
   * kapıda ödemeli kargolanmamış siparişler iptal olur; ödenmişler emanette tamamlanır.
   */
  penaltyCancelled: {
    from: ['PENDING_PAYMENT', 'AWAITING_SHIPMENT'],
    to: 'CANCELLED',
    actors: ['SYSTEM'],
    effects: (_o, { now }) => ({ cancelledAt: now }),
    listing: 'release',
    stock: 'release',
  },
  codExpired: {
    from: ['AWAITING_SHIPMENT'],
    to: 'CANCELLED',
    actors: ['SYSTEM'],
    fulfillments: COD,
    guard: (o, now) => due(o.autoRefundAt, now),
    effects: (_o, { now }) => ({ cancelledAt: now }),
    listing: 'release',
  },
  // --- Kapora (Faz 8h, ADR-0060) --------------------------------------------------------
  // Randevu saati geçti: alıcı satışın gerçekleştiğini onaylar, sorun bildirir veya süre
  // dolunca kapora satıcıya geçer (onay ve uyuşmazlık kuralları teslimdekiyle aynı).
  appointmentPassed: {
    from: ['PAID'],
    to: 'DELIVERED',
    actors: ['SYSTEM'],
    fulfillments: DEPOSIT,
    guard: (o, now) => (o.appointmentAt ? due(o.appointmentAt, now) : 'payment.errors.notYet'),
    effects: deliveredAt,
  },
  // Alıcı vazgeçti: kapora satıcıya geçer, ilan yeniden yayına alınır (satış olmadı).
  depositForfeited: {
    from: ['PAID', 'DELIVERED'],
    to: 'COMPLETED',
    actors: ['BUYER'],
    fulfillments: DEPOSIT,
    effects: completed,
    ledger: releaseLines,
    command: 'APPROVE',
    listing: 'release',
  },
};

export function isOrderEvent(value: string): value is OrderEvent {
  return (ORDER_EVENTS as readonly string[]).includes(value);
}
