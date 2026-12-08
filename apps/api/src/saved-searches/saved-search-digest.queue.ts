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
import { SavedSearchDigestService } from './saved-search-digest.service.js';

export const SAVED_SEARCH_DIGEST_QUEUE = 'saved-search-digest';

/**
 * Günlük kayıtlı arama özeti: her market kendi saat diliminde, `SAVED_SEARCH_DIGEST_CRON`
 * saatinde taranır. Zamanlayıcı kimliği sabit olduğundan birden fazla süreç işi çoğaltmaz.
 */
@Injectable()
export class SavedSearchDigestQueue implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(SavedSearchDigestQueue.name);
  private queue: Queue | undefined;
  private worker: Worker | undefined;
  private readonly connections: Redis[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly digest: SavedSearchDigestService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.JOBS_WORKER_ENABLED) return;
    this.worker = new Worker(SAVED_SEARCH_DIGEST_QUEUE, (job) => this.handle(job), {
      connection: this.connection(),
      concurrency: 1,
    });
    this.worker.on('failed', (job, error) =>
      this.logger.error(`İş başarısız (${job?.name ?? '?'}): ${error.message}`),
    );
    this.worker.on('error', (error) => this.logger.error(`Worker hatası: ${error.message}`));
    this.queue = new Queue(SAVED_SEARCH_DIGEST_QUEUE, {
      connection: this.connection(),
      defaultJobOptions: { removeOnComplete: 100, removeOnFail: 1000 },
    });
    for (const market of MARKETS) {
      await this.queue.upsertJobScheduler(
        `saved-search-digest-${market}`,
        { pattern: this.env.SAVED_SEARCH_DIGEST_CRON, tz: getMarketConfig(market).timeZone },
        { name: 'digest', data: { market } },
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((c) => c.quit().catch(() => undefined)));
  }

  async handle(job: Pick<Job<{ market: Market }>, 'name' | 'data'>): Promise<number> {
    if (job.name !== 'digest' || !MARKETS.includes(job.data.market)) {
      throw new Error(`Bilinmeyen iş: ${job.name}`);
    }
    return this.digest.digest(job.data.market);
  }

  private connection(): Redis {
    const connection = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null });
    connection.on('error', (error) => this.logger.warn(`Kuyruk Redis hatası: ${error.message}`));
    this.connections.push(connection);
    return connection;
  }
}
