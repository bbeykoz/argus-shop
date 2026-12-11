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
import { PhishingScanService } from './phishing-scan.service.js';

export const PHISHING_SCAN_QUEUE = 'phishing-scan';
const HOUR_MS = 3_600_000;

/**
 * Sahte alan adı tarama kuyruğu (Faz 7f, ADR-0049): market başına, market ayarındaki aralıkla
 * tekrarlanan iş. Worker yalnızca `JOBS_WORKER_ENABLED=true` olan süreçte çalışır.
 */
@Injectable()
export class PhishingScanQueue implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(PhishingScanQueue.name);
  private queue: Queue | undefined;
  private worker: Worker | undefined;
  private readonly connections: Redis[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly scanner: PhishingScanService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.JOBS_WORKER_ENABLED) return;
    this.worker = new Worker(PHISHING_SCAN_QUEUE, (job) => this.handle(job), {
      connection: this.connection(),
      concurrency: 1,
    });
    this.worker.on('failed', (job, error) => {
      this.logger.error(
        `Sahte alan adı taraması başarısız (${job?.name ?? '?'}): ${error.message}`,
      );
    });
    this.worker.on('error', (error) => this.logger.error(`Worker hatası: ${error.message}`));
    this.queue = new Queue(PHISHING_SCAN_QUEUE, {
      connection: this.connection(),
      defaultJobOptions: { removeOnComplete: true, removeOnFail: true },
    });
    for (const market of MARKETS) {
      await this.queue.upsertJobScheduler(
        `phishing-scan-${market}`,
        { every: getMarketConfig(market).phishing.scanHours * HOUR_MS },
        { name: 'scan', data: { market } },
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
    if (job.name !== 'scan' || !market || !MARKETS.includes(market)) {
      throw new Error(`Geçersiz iş: ${job.name}`);
    }
    return this.scanner.scan(market);
  }

  private connection(): Redis {
    const connection = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null });
    connection.on('error', (error) => this.logger.warn(`Kuyruk Redis hatası: ${error.message}`));
    this.connections.push(connection);
    return connection;
  }
}
