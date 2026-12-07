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
import { ListingPhotosService } from './listing-photos.service.js';
import { ListingsService } from './listings.service.js';

export const LISTINGS_QUEUE = 'listings';

/**
 * İlan bakım işleri: süresi dolan ilanları EXPIRED'a çeker, takılan fotoğrafları yeniden
 * kuyruğa alır. Yalnızca
 * `JOBS_WORKER_ENABLED=true` olan süreçte çalışır; zamanlayıcı kimliği sabit olduğundan birden
 * fazla süreç aynı işi çoğaltmaz.
 */
@Injectable()
export class ListingsQueue implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ListingsQueue.name);
  private queue: Queue | undefined;
  private worker: Worker | undefined;
  private readonly connections: Redis[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly listings: ListingsService,
    private readonly photos: ListingPhotosService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.JOBS_WORKER_ENABLED) return;
    this.worker = new Worker(LISTINGS_QUEUE, (job) => this.handle(job), {
      connection: this.connection(),
      concurrency: 1,
    });
    this.worker.on('failed', (job, error) =>
      this.logger.error(`İş başarısız (${job?.name ?? '?'}): ${error.message}`),
    );
    this.worker.on('error', (error) => this.logger.error(`Worker hatası: ${error.message}`));
    this.queue = new Queue(LISTINGS_QUEUE, {
      connection: this.connection(),
      defaultJobOptions: { removeOnComplete: 100, removeOnFail: 1000 },
    });
    await this.queue.upsertJobScheduler(
      'listings-expire',
      { every: this.env.LISTING_SWEEP_INTERVAL_MINUTES * 60_000 },
      { name: 'expire' },
    );
    await this.queue.upsertJobScheduler(
      'listings-photos-requeue',
      { every: this.env.LISTING_SWEEP_INTERVAL_MINUTES * 60_000 },
      { name: 'requeuePhotos' },
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((c) => c.quit().catch(() => undefined)));
  }

  /** Her market kendi veritabanında taranır; bir marketin hatası diğerini durdurmaz. */
  async handle(job: Pick<Job, 'name'>): Promise<Record<string, number>> {
    const task =
      job.name === 'expire'
        ? (market: Market, now: Date) => this.listings.expireDue(market, now)
        : job.name === 'requeuePhotos'
          ? (market: Market, now: Date) => this.photos.requeueStuck(market, now)
          : undefined;
    if (!task) throw new Error(`Bilinmeyen iş: ${job.name}`);
    const result: Record<string, number> = {};
    const now = new Date();
    const failures: string[] = [];
    for (const market of MARKETS) {
      try {
        result[market] = await task(market, now);
      } catch (error) {
        failures.push(`${market}: ${(error as Error).message}`);
      }
    }
    if (failures.length > 0) throw new Error(failures.join('; '));
    return result;
  }

  private connection(): Redis {
    const connection = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null });
    connection.on('error', (error) => this.logger.warn(`Kuyruk Redis hatası: ${error.message}`));
    this.connections.push(connection);
    return connection;
  }
}
