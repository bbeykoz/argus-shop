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
import { AnalyticsRollupService } from './analytics-rollup.service.js';

export const ANALYTICS_QUEUE = 'analytics';
/** Her saat: Redis'teki günlük sayıları özet tablolarına yazar. */
const HOURLY_PATTERN = '7 * * * *';

interface RollupJob {
  readonly market: Market;
}

/**
 * Analitik kuyruğu (ADR-0063). İş tekrar çalıştırılabilir (özet üzerine yazılır); worker ve
 * planlama yalnızca `JOBS_WORKER_ENABLED=true` süreçte.
 */
@Injectable()
export class AnalyticsQueue implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(AnalyticsQueue.name);
  private queue: Queue | undefined;
  private worker: Worker | undefined;
  private readonly connections: Redis[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly rollups: AnalyticsRollupService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.JOBS_WORKER_ENABLED) return;
    this.worker = new Worker(ANALYTICS_QUEUE, (job) => this.handle(job), {
      connection: this.connection(),
      concurrency: 1,
    });
    this.worker.on('failed', (job, error) =>
      this.logger.error(`İş başarısız (${job?.name ?? '?'}): ${error.message}`),
    );
    this.worker.on('error', (error) => this.logger.error(`Worker hatası: ${error.message}`));
    this.queue = new Queue(ANALYTICS_QUEUE, {
      connection: this.connection(),
      defaultJobOptions: { removeOnComplete: 1000, removeOnFail: 5000 },
    });
    for (const market of MARKETS) {
      await this.queue.upsertJobScheduler(
        `analytics-rollup-${market}`,
        { pattern: HOURLY_PATTERN },
        { name: 'rollup', data: { market } satisfies RollupJob },
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((c) => c.quit().catch(() => undefined)));
  }

  async handle(job: Pick<Job, 'name' | 'data'>, now = new Date()): Promise<unknown> {
    if (job.name !== 'rollup') throw new Error(`Bilinmeyen iş: ${job.name}`);
    return this.rollups.rollup((job.data as RollupJob).market, now);
  }

  /** BullMQ engelleyici komutlar kullanır; her bileşen kendi bağlantısını alır. */
  private connection(): Redis {
    const connection = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null });
    connection.on('error', (error) => this.logger.warn(`Kuyruk Redis hatası: ${error.message}`));
    this.connections.push(connection);
    return connection;
  }
}
