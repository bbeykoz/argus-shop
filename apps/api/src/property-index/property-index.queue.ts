import { getMarketConfig } from '@argus/config';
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
import { PropertyIndexService } from './property-index.service.js';

export const PROPERTY_INDEX_QUEUE = 'property-index';
/** Pazartesi gecesi, marketin saat diliminde. */
const WEEKLY_PATTERN = '40 4 * * 1';

interface SnapshotJob {
  readonly market: Market;
}

/**
 * Emlak endeksinin haftalık kaydı (ADR-0132). İş tekrar çalıştırılabilir: aynı haftanın kaydı
 * yenilenir. Worker ve planlama yalnızca `JOBS_WORKER_ENABLED=true` süreçte.
 */
@Injectable()
export class PropertyIndexQueue implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(PropertyIndexQueue.name);
  private queue: Queue | undefined;
  private worker: Worker | undefined;
  private readonly connections: Redis[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly propertyIndex: PropertyIndexService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.JOBS_WORKER_ENABLED) return;
    this.worker = new Worker(PROPERTY_INDEX_QUEUE, (job) => this.handle(job), {
      connection: this.connection(),
      concurrency: 1,
    });
    this.worker.on('failed', (job, error) =>
      this.logger.error(`İş başarısız (${job?.name ?? '?'}): ${error.message}`),
    );
    this.worker.on('error', (error) => this.logger.error(`Worker hatası: ${error.message}`));
    this.queue = new Queue(PROPERTY_INDEX_QUEUE, {
      connection: this.connection(),
      defaultJobOptions: {
        // Arama motoru o an kapalıysa hafta boş kalmasın.
        attempts: 5,
        backoff: { type: 'exponential', delay: 60_000 },
        removeOnComplete: 100,
        removeOnFail: 500,
      },
    });
    for (const market of MARKETS) {
      await this.queue.upsertJobScheduler(
        `property-index-${market}`,
        { pattern: WEEKLY_PATTERN, tz: getMarketConfig(market).timeZone },
        { name: 'snapshot', data: { market } satisfies SnapshotJob },
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((c) => c.quit().catch(() => undefined)));
  }

  async handle(job: Pick<Job, 'name' | 'data'>, now = new Date()): Promise<number> {
    const { market } = job.data as SnapshotJob;
    if (!MARKETS.includes(market)) throw new Error(`Bilinmeyen market: ${String(market)}`);
    if (job.name !== 'snapshot') throw new Error(`Bilinmeyen iş: ${job.name}`);
    return this.propertyIndex.snapshot(market, now);
  }

  /** BullMQ engelleyici komutlar kullanır; her bileşen kendi bağlantısını alır. */
  private connection(): Redis {
    const connection = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null });
    connection.on('error', (error) => this.logger.warn(`Kuyruk Redis hatası: ${error.message}`));
    this.connections.push(connection);
    return connection;
  }
}
