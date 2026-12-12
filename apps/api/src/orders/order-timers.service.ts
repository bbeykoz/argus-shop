import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import { DisputeDecisionsService } from '../disputes/dispute-decisions.service.js';
import { DisputesService } from '../disputes/disputes.service.js';
import type { Order, Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { StandingService } from '../penalties/standing.service.js';
import { ShippingService } from '../shipping/shipping.service.js';
import type { OrderEvent } from './order-machine.js';
import { OrderNotifier } from './order-notifier.service.js';
import { OrderTransitions, RISK_CLEAR } from './order-transitions.service.js';

const BATCH = 100;
const HOUR_MS = 3_600_000;

type ReminderKind = 'ship' | 'approve' | 'appointment';

/** Hatırlatmanın süresi, alanları ve sürenin başladığı an. */
const REMINDERS: Record<
  ReminderKind,
  {
    readonly where: Prisma.OrderWhereInput;
    readonly deadline: 'shipDeadline' | 'approveDeadline' | 'appointmentAt';
    readonly marker: 'shipReminderAt' | 'approveReminderAt' | 'appointmentReminderAt';
    readonly start: (o: Order) => Date | null;
  }
> = {
  ship: {
    where: { status: { in: ['PAID', 'AWAITING_SHIPMENT'] }, shipReminderAt: null },
    deadline: 'shipDeadline',
    marker: 'shipReminderAt',
    // Kapıda ödemede süre sipariş açılınca başlar.
    start: (o) => o.paidAt ?? o.createdAt,
  },
  approve: {
    where: { status: 'DELIVERED', approveReminderAt: null },
    deadline: 'approveDeadline',
    marker: 'approveReminderAt',
    start: (o) => o.deliveredAt,
  },
  // Kapora randevusu (Faz 8h): pencereden yakın girilen randevuda işaret randevuyla konur.
  appointment: {
    where: { status: 'PAID', fulfillment: 'DEPOSIT', appointmentReminderAt: null },
    deadline: 'appointmentAt',
    marker: 'appointmentReminderAt',
    start: () => null,
  },
};

/** Anında teslim ödemeyle birlikte denenir; bu kadar sonra hâlâ bekleyen tarama ile yeniden. */
const INSTANT_RETRY_MS = 60_000;

export interface SweepResult {
  readonly paymentExpired: number;
  readonly digitalDelivered: number;
  readonly payoutsReleased: number;
  readonly autoRefunded: number;
  readonly autoApproved: number;
  readonly codExpired: number;
  readonly disputesAccepted: number;
  readonly returnsExpired: number;
  readonly inspectionsExpired: number;
  readonly returnsLost: number;
  /** İtiraz süresi dolan hakem kararları uygulandı (Faz 7c). */
  readonly decisionsApplied: number;
  readonly returnReminders: number;
  readonly shipReminders: number;
  readonly approveReminders: number;
  readonly appointmentReminders: number;
  /** Kapora randevusunun saati geçti (Faz 8h). */
  readonly appointmentsPassed: number;
  readonly polled: number;
  readonly idempotencyKeysDeleted: number;
  /** Süresi dolan kısıtlama ve askıya almalar kalktı (Faz 7e, ADR-0048). */
  readonly standingsLifted: number;
}

/**
 * Sipariş zamanlayıcıları (ADR-0032): süresi dolan siparişleri tarar ve sistem olayını uygular.
 * Tek tarama işi bütün süreleri kapsar; iş kaybolsa da bir sonraki tarama yakalar. Olay
 * uygulanamazsa (sipariş bu arada değişti) atlanır.
 */
@Injectable()
export class OrderTimersService {
  private readonly logger = new Logger(OrderTimersService.name);

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly databases: DatabaseRouter,
    private readonly transitions: OrderTransitions,
    private readonly shipping: ShippingService,
    private readonly notifier: OrderNotifier,
    private readonly disputes: DisputesService,
    private readonly decisions: DisputeDecisionsService,
    private readonly standing: StandingService,
  ) {}

  async sweep(market: Market, now = new Date()): Promise<SweepResult> {
    const paymentExpired = await this.due(
      market,
      { status: 'PENDING_PAYMENT', paymentDeadline: { lte: now } },
      'paymentExpired',
      now,
    );
    const digitalDelivered = await this.due(
      market,
      {
        status: 'PAID',
        fulfillment: 'DIGITAL',
        digitalDelivery: 'INSTANT',
        paidAt: { lte: new Date(now.getTime() - INSTANT_RETRY_MS) },
      },
      'digitalDelivered',
      now,
    );
    const autoRefunded = await this.due(
      market,
      { status: 'PAID', autoRefundAt: { lte: now } },
      'autoRefunded',
      now,
    );
    const autoApproved = await this.due(
      market,
      { status: 'DELIVERED', approveDeadline: { lte: now } },
      'autoApproved',
      now,
    );
    const codExpired = await this.due(
      market,
      { status: 'AWAITING_SHIPMENT', autoRefundAt: { lte: now } },
      'codExpired',
      now,
    );
    const appointmentsPassed = await this.due(
      market,
      { status: 'PAID', fulfillment: 'DEPOSIT', appointmentAt: { lte: now } },
      'appointmentPassed',
      now,
    );
    const disputes = await this.disputes.sweep(market, now);
    const decisionsApplied = await this.decisions.sweep(market, now);
    const payoutsReleased = await this.releasePayouts(market, now);
    const shipReminders = await this.remind(market, 'ship', now);
    const approveReminders = await this.remind(market, 'approve', now);
    const appointmentReminders = await this.remind(market, 'appointment', now);
    const polled = await this.shipping.poll(market, now);
    const ttl = this.env.IDEMPOTENCY_KEY_TTL_HOURS * 3_600_000;
    const { count: idempotencyKeysDeleted } = await this.databases
      .db(market)
      .idempotencyKey.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - ttl) } } });
    const standingsLifted = await this.standing.sweep(market, now);
    return {
      paymentExpired,
      digitalDelivered,
      payoutsReleased,
      autoRefunded,
      autoApproved,
      codExpired,
      appointmentsPassed,
      disputesAccepted: disputes.accepted,
      returnsExpired: disputes.returnsExpired,
      inspectionsExpired: disputes.inspectionsExpired,
      returnsLost: disputes.returnsLost,
      decisionsApplied,
      returnReminders: disputes.returnReminders,
      shipReminders,
      approveReminders,
      appointmentReminders,
      polled,
      idempotencyKeysDeleted,
      standingsLifted,
    };
  }

  /**
   * Süre dolmadan market ayarındaki saat kadar önce bir kez hatırlatır (Faz 5g). İşaret
   * koşullu güncellemeyle konur: iki tarama aynı siparişi iki kez hatırlatmaz. Süresi
   * hatırlatma penceresinden kısa olan sipariş (ör. dijital onay) işaretlenir ama bildirim
   * almaz; teslim bildirimi zaten aynı anda gitti.
   */
  private async remind(market: Market, kind: ReminderKind, now: Date): Promise<number> {
    const { deadline, marker, where, start } = REMINDERS[kind];
    const windowMs = getMarketConfig(market).payments.timers.reminderHours * HOUR_MS;
    const db = this.databases.db(market);
    const rows = await db.order.findMany({
      where: { ...where, [deadline]: { gt: now, lte: new Date(now.getTime() + windowMs) } },
      orderBy: { [deadline]: 'asc' },
      take: BATCH,
    });
    let sent = 0;
    for (const order of rows) {
      const due = order[deadline];
      if (!due) continue;
      const { count } = await db.order.updateMany({
        where: { id: order.id, status: order.status, [marker]: null },
        data: { [marker]: now },
      });
      if (count === 0) continue;
      const begun = start(order);
      if (begun && due.getTime() - begun.getTime() <= windowMs) continue;
      const hours = Math.max(1, Math.ceil((due.getTime() - now.getTime()) / HOUR_MS));
      await this.notifier.reminder(market, order, kind, hours);
      sent += 1;
    }
    return sent;
  }

  /** Hesap satışında bekleme süresi dolan kazançları bırakır (alıcı bildirimi yoksa). */
  private async releasePayouts(market: Market, now: Date): Promise<number> {
    const rows = await this.databases.db(market).order.findMany({
      where: {
        status: 'COMPLETED',
        payoutReleaseAt: { lte: now },
        payoutReleasedAt: null,
        payoutHeldAt: null,
        ...RISK_CLEAR,
      },
      select: { id: true },
      orderBy: { payoutReleaseAt: 'asc' },
      take: BATCH,
    });
    let released = 0;
    for (const { id } of rows) {
      try {
        if (await this.transitions.releasePayout(market, id, now)) released += 1;
      } catch (error) {
        this.logger.warn(`Kazanç bırakılamadı (${id}): ${String(error)}`);
      }
    }
    return released;
  }

  private async due(
    market: Market,
    where: Prisma.OrderWhereInput,
    event: OrderEvent,
    now: Date,
  ): Promise<number> {
    const rows = await this.databases.db(market).order.findMany({
      where,
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: BATCH,
    });
    let applied = 0;
    for (const { id } of rows) {
      try {
        const { replayed } = await this.transitions.apply(market, id, event, {
          actor: 'SYSTEM',
          now,
        });
        if (!replayed) applied += 1;
      } catch (error) {
        this.logger.warn(`Zamanlayıcı olayı uygulanamadı (${event} ${id}): ${String(error)}`);
      }
    }
    return applied;
  }
}
