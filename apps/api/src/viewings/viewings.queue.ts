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
import { ViewingsService } from './viewings.service.js';

export const VIEWINGS_QUEUE = 'viewings';
/** Her on dakikada bir. */
const PATTERN = '*/10 * * * *';

interface ViewingsJob {
  readonly market: Market;
}

/**
 * Randevu hatırlatmaları (ADR-0149). Tekrar çalıştırılabilir: gönderilen hatırlatma yeniden gitmez.
 * Worker ve planlama yalnızca `JOBS_WORKER_ENABLED=true` süreçte.
 */
@Injectable()
export class ViewingsQueue implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ViewingsQueue.name);
  private queue: Queue | undefined;
  private worker: Worker | undefined;
  private readonly connections: Redis[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly viewings: ViewingsService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.JOBS_WORKER_ENABLED) return;
    this.worker = new Worker(VIEWINGS_QUEUE, (job) => this.handle(job), {
      connection: this.connection(),
      concurrency: 1,
    });
    this.worker.on('failed', (job, error) =>
      this.logger.error(`İş başarısız (${job?.name ?? '?'}): ${error.message}`),
    );
    this.worker.on('error', (error) => this.logger.error(`Worker hatası: ${error.message}`));
    this.queue = new Queue(VIEWINGS_QUEUE, {
      connection: this.connection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 30_000 },
        removeOnComplete: 100,
        removeOnFail: 500,
      },
    });
    for (const market of MARKETS) {
      await this.queue.upsertJobScheduler(
        `viewings-remind-${market}`,
        { pattern: PATTERN },
        { name: 'remind', data: { market } satisfies ViewingsJob },
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((c) => c.quit().catch(() => undefined)));
  }

  async handle(job: Pick<Job, 'name' | 'data'>, now = new Date()): Promise<number> {
    const { market } = job.data as ViewingsJob;
    if (!MARKETS.includes(market)) throw new Error(`Bilinmeyen market: ${String(market)}`);
    if (job.name === 'remind') return this.viewings.remind(market, now);
    throw new Error(`Bilinmeyen iş: ${job.name}`);
  }

  /** BullMQ engelleyici komutlar kullanır; her bileşen kendi bağlantısını alır. */
  private connection(): Redis {
    const connection = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null });
    connection.on('error', (error) => this.logger.warn(`Kuyruk Redis hatası: ${error.message}`));
    this.connections.push(connection);
    return connection;
  }
}
