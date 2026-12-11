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
import { StoreSubscriptionsService } from './store-subscriptions.service.js';

export const STORES_QUEUE = 'stores';
/** Her saat başı: hatırlatma, otomatik yenileme ve bitiş bildirimi. */
const HOURLY_PATTERN = '7 * * * *';

interface RenewJob {
  readonly market: Market;
}

/**
 * Mağaza abonelik kuyruğu (ADR-0057). İş tekrar çalıştırılabilir (her adım koşullu günceller);
 * worker ve planlama yalnızca `JOBS_WORKER_ENABLED=true` süreçte.
 */
@Injectable()
export class StoresQueue implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(StoresQueue.name);
  private queue: Queue | undefined;
  private worker: Worker | undefined;
  private readonly connections: Redis[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly subscriptions: StoreSubscriptionsService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.JOBS_WORKER_ENABLED) return;
    this.worker = new Worker(STORES_QUEUE, (job) => this.handle(job), {
      connection: this.connection(),
      concurrency: 1,
    });
    this.worker.on('failed', (job, error) =>
      this.logger.error(`İş başarısız (${job?.name ?? '?'}): ${error.message}`),
    );
    this.worker.on('error', (error) => this.logger.error(`Worker hatası: ${error.message}`));
    this.queue = new Queue(STORES_QUEUE, {
      connection: this.connection(),
      defaultJobOptions: { removeOnComplete: 1000, removeOnFail: 5000 },
    });
    for (const market of MARKETS) {
      await this.queue.upsertJobScheduler(
        `stores-renewals-${market}`,
        { pattern: HOURLY_PATTERN },
        { name: 'renewals', data: { market } satisfies RenewJob },
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((c) => c.quit().catch(() => undefined)));
  }

  async handle(job: Pick<Job, 'name' | 'data'>, now = new Date()): Promise<unknown> {
    if (job.name !== 'renewals') throw new Error(`Bilinmeyen iş: ${job.name}`);
    return this.subscriptions.runRenewals((job.data as RenewJob).market, now);
  }

  /** BullMQ engelleyici komutlar kullanır; her bileşen kendi bağlantısını alır. */
  private connection(): Redis {
    const connection = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null });
    connection.on('error', (error) => this.logger.warn(`Kuyruk Redis hatası: ${error.message}`));
    this.connections.push(connection);
    return connection;
  }
}
