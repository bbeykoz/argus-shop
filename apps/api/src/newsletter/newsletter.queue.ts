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
import { NewsletterService } from './newsletter.service.js';

export const NEWSLETTER_QUEUE = 'newsletter';
/** Saat başını beş geçe; günü ve saati market ayarı belirler (panelden değişebilir). */
const PATTERN = '5 * * * *';

/** Bülten zamanlayıcısı: market başına bir iş, tek işçi; süreç çoğalsa da iş çoğalmaz. */
@Injectable()
export class NewsletterQueue implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(NewsletterQueue.name);
  private queue: Queue | undefined;
  private worker: Worker | undefined;
  private readonly connections: Redis[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly newsletter: NewsletterService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.JOBS_WORKER_ENABLED) return;
    this.worker = new Worker(NEWSLETTER_QUEUE, (job) => this.handle(job), {
      connection: this.connection(),
      concurrency: 1,
    });
    this.worker.on('failed', (job, error) =>
      this.logger.error(`İş başarısız (${job?.name ?? '?'}): ${error.message}`),
    );
    this.worker.on('error', (error) => this.logger.error(`Worker hatası: ${error.message}`));
    this.queue = new Queue(NEWSLETTER_QUEUE, {
      connection: this.connection(),
      defaultJobOptions: { removeOnComplete: 100, removeOnFail: 1000 },
    });
    for (const market of MARKETS) {
      await this.queue.upsertJobScheduler(
        `newsletter-${market}`,
        { pattern: PATTERN, tz: getMarketConfig(market).timeZone },
        { name: 'issue', data: { market } },
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((c) => c.quit().catch(() => undefined)));
  }

  async handle(job: Pick<Job<{ market: Market }>, 'name' | 'data'>): Promise<number> {
    if (job.name !== 'issue' || !MARKETS.includes(job.data.market)) {
      throw new Error(`Bilinmeyen iş: ${job.name}`);
    }
    return this.newsletter.run(job.data.market);
  }

  private connection(): Redis {
    const connection = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null });
    connection.on('error', (error) => this.logger.warn(`Kuyruk Redis hatası: ${error.message}`));
    this.connections.push(connection);
    return connection;
  }
}
