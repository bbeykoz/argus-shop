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
import { StoreFollowDigestService } from './store-follow-digest.service.js';
import { StoreShelvesService } from './store-shelves.service.js';
import { StoreSubscriptionsService } from './store-subscriptions.service.js';

export const STORES_QUEUE = 'stores';
/** Her saat başı: hatırlatma, otomatik yenileme ve bitiş bildirimi. */
const HOURLY_PATTERN = '7 * * * *';
/** Gece bir kez: penceresi dolan satış ve indirimler (giydirme d3). */
const SHELVES_PATTERN = '20 3 * * *';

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
    private readonly follows: StoreFollowDigestService,
    private readonly shelves: StoreShelvesService,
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
      // Takip özeti (giydirme d1): kayıtlı arama özetiyle aynı saatte, marketin saat diliminde.
      await this.queue.upsertJobScheduler(
        `stores-follow-digest-${market}`,
        { pattern: this.env.SAVED_SEARCH_DIGEST_CRON, tz: getMarketConfig(market).timeZone },
        { name: 'follow-digest', data: { market } satisfies RenewJob },
      );
      await this.queue.upsertJobScheduler(
        `stores-shelves-${market}`,
        { pattern: SHELVES_PATTERN, tz: getMarketConfig(market).timeZone },
        { name: 'shelves', data: { market } satisfies RenewJob },
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((c) => c.quit().catch(() => undefined)));
  }

  async handle(job: Pick<Job, 'name' | 'data'>, now = new Date()): Promise<unknown> {
    const market = (job.data as RenewJob).market;
    if (!MARKETS.includes(market)) throw new Error(`Bilinmeyen market: ${String(market)}`);
    if (job.name === 'renewals') return this.subscriptions.runRenewals(market, now);
    if (job.name === 'follow-digest') return this.follows.digest(market, now);
    if (job.name === 'shelves') return this.shelves.refresh(market, now);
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
