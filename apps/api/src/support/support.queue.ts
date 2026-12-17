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
import { SupportDeskService } from './support-desk.service.js';

export const SUPPORT_QUEUE = 'support';
/** Her saat başı: yanıtsız kalan talepleri otomatik kapatır. */
const HOURLY_PATTERN = '17 * * * *';

interface AutoCloseJob {
  readonly market: Market;
}

/**
 * Destek talebi kuyruğu (ADR-0062). İş tekrar çalıştırılabilir (her talep koşullu güncellenir);
 * worker ve planlama yalnızca `JOBS_WORKER_ENABLED=true` süreçte.
 */
@Injectable()
export class SupportQueue implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(SupportQueue.name);
  private queue: Queue | undefined;
  private worker: Worker | undefined;
  private readonly connections: Redis[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly desk: SupportDeskService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.JOBS_WORKER_ENABLED) return;
    this.worker = new Worker(SUPPORT_QUEUE, (job) => this.handle(job), {
      connection: this.connection(),
      concurrency: 1,
    });
    this.worker.on('failed', (job, error) =>
      this.logger.error(`İş başarısız (${job?.name ?? '?'}): ${error.message}`),
    );
    this.worker.on('error', (error) => this.logger.error(`Worker hatası: ${error.message}`));
    this.queue = new Queue(SUPPORT_QUEUE, {
      connection: this.connection(),
      defaultJobOptions: { removeOnComplete: 1000, removeOnFail: 5000 },
    });
    for (const market of MARKETS) {
      await this.queue.upsertJobScheduler(
        `support-auto-close-${market}`,
        { pattern: HOURLY_PATTERN },
        { name: 'autoClose', data: { market } satisfies AutoCloseJob },
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((c) => c.quit().catch(() => undefined)));
  }

  async handle(job: Pick<Job, 'name' | 'data'>, now = new Date()): Promise<unknown> {
    if (job.name !== 'autoClose') throw new Error(`Bilinmeyen iş: ${job.name}`);
    return this.desk.autoClose((job.data as AutoCloseJob).market, now);
  }

  /** BullMQ engelleyici komutlar kullanır; her bileşen kendi bağlantısını alır. */
  private connection(): Redis {
    const connection = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null });
    connection.on('error', (error) => this.logger.warn(`Kuyruk Redis hatası: ${error.message}`));
    this.connections.push(connection);
    return connection;
  }
}
