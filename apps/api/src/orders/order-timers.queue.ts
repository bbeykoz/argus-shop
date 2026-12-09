import { MARKETS, type Market } from '@argus/types';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { type Job, Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { ENV, type Env } from '../config/env.js';
import { OrderTimersService } from './order-timers.service.js';

export const ORDER_TIMERS_QUEUE = 'order-timers';

/**
 * Sipariş zamanlayıcı kuyruğu (ADR-0032): market başına tekrarlanan tarama işi. Worker yalnızca
 * `JOBS_WORKER_ENABLED=true` olan süreçte çalışır.
 */
@Injectable()
export class OrderTimersQueue implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(OrderTimersQueue.name);
  private queue: Queue | undefined;
  private worker: Worker | undefined;
  private readonly connections: Redis[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly timers: OrderTimersService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.JOBS_WORKER_ENABLED) return;
    this.worker = new Worker(ORDER_TIMERS_QUEUE, (job) => this.handle(job), {
      connection: this.connection(),
      concurrency: 1,
    });
    this.worker.on('failed', (job, error) => {
      this.logger.error(
        `Sipariş zamanlayıcı işi başarısız (${job?.name ?? '?'}): ${error.message}`,
      );
    });
    this.worker.on('error', (error) => this.logger.error(`Worker hatası: ${error.message}`));
    const queue = this.getQueue();
    for (const market of MARKETS) {
      await queue.upsertJobScheduler(
        `order-timers-sweep-${market}`,
        { every: this.env.ORDER_TIMER_SWEEP_SECONDS * 1_000 },
        { name: 'sweep', data: { market } },
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((c) => c.quit().catch(() => undefined)));
  }

  async handle(job: Pick<Job, 'name' | 'data'>): Promise<unknown> {
    const market = (job.data as { market?: Market }).market;
    if (job.name !== 'sweep' || !market || !MARKETS.includes(market)) {
      throw new Error(`Geçersiz iş: ${job.name}`);
    }
    return this.timers.sweep(market);
  }

  private getQueue(): Queue {
    this.queue ??= new Queue(ORDER_TIMERS_QUEUE, {
      connection: this.connection(),
      defaultJobOptions: { removeOnComplete: true, removeOnFail: true },
    });
    return this.queue;
  }

  private connection(): Redis {
    const connection = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null });
    connection.on('error', (error) => this.logger.warn(`Kuyruk Redis hatası: ${error.message}`));
    this.connections.push(connection);
    return connection;
  }
}
