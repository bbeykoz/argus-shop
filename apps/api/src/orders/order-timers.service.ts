import type { Market } from '@argus/types';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import type { Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { ShippingService } from '../shipping/shipping.service.js';
import type { OrderEvent } from './order-machine.js';
import { OrderTransitions } from './order-transitions.service.js';

const BATCH = 100;

export interface SweepResult {
  readonly paymentExpired: number;
  readonly autoRefunded: number;
  readonly autoApproved: number;
  readonly codExpired: number;
  readonly polled: number;
  readonly idempotencyKeysDeleted: number;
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
  ) {}

  async sweep(market: Market, now = new Date()): Promise<SweepResult> {
    const paymentExpired = await this.due(
      market,
      { status: 'PENDING_PAYMENT', paymentDeadline: { lte: now } },
      'paymentExpired',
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
    const polled = await this.shipping.poll(market, now);
    const ttl = this.env.IDEMPOTENCY_KEY_TTL_HOURS * 3_600_000;
    const { count: idempotencyKeysDeleted } = await this.databases
      .db(market)
      .idempotencyKey.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - ttl) } } });
    return {
      paymentExpired,
      autoRefunded,
      autoApproved,
      codExpired,
      polled,
      idempotencyKeysDeleted,
    };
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
