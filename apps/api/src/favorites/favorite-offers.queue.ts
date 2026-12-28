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
import { FavoriteOffersService } from './favorite-offers.service.js';

export const FAVORITE_OFFERS_QUEUE = 'favorite-offers';
/** Kuyruğa ekleme bu sürede bitmezse istek bekletilmez. */
const ENQUEUE_TIMEOUT_MS = 3_000;

interface NotifyJob {
  readonly market: Market;
  readonly id: string;
}

/**
 * Favorilere özel fiyat bildirimleri: yüzlerce alıcıya bildirim satıcının isteğini bekletmesin
 * diye kuyrukta gönderilir. Kuyruk yazılamazsa teklif yine geçerlidir (alıcı favorilerinde ve
 * ilan sayfasında görür), yalnızca bildirim gitmez.
 */
@Injectable()
export class FavoriteOffersQueue implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(FavoriteOffersQueue.name);
  private queue: Queue | undefined;
  private worker: Worker | undefined;
  private readonly connections: Redis[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly offers: FavoriteOffersService,
  ) {}

  async enqueue(market: Market, id: string): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.getQueue().add('notify', { market, id } satisfies NotifyJob, {
          jobId: `favorite-offer-${id}`,
        }),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('zaman aşımı')), ENQUEUE_TIMEOUT_MS);
        }),
      ]);
    } catch (error) {
      this.logger.warn(`Özel fiyat bildirimi kuyruğa yazılamadı: ${String(error)}`);
    } finally {
      clearTimeout(timer);
    }
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.JOBS_WORKER_ENABLED) return;
    this.worker = new Worker(FAVORITE_OFFERS_QUEUE, (job) => this.handle(job), {
      connection: this.connection(),
      concurrency: 2,
    });
    this.worker.on('failed', (job, error) =>
      this.logger.error(`İş başarısız (${job?.name ?? '?'}): ${error.message}`),
    );
    this.worker.on('error', (error) => this.logger.error(`Worker hatası: ${error.message}`));
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((c) => c.quit().catch(() => undefined)));
  }

  async handle(job: Pick<Job<NotifyJob>, 'name' | 'data'>): Promise<number> {
    if (job.name !== 'notify' || !MARKETS.includes(job.data.market)) {
      throw new Error(`Bilinmeyen iş: ${job.name}`);
    }
    return this.offers.deliver(job.data.market, job.data.id);
  }

  private getQueue(): Queue {
    this.queue ??= new Queue(FAVORITE_OFFERS_QUEUE, {
      connection: this.connection(),
      defaultJobOptions: { removeOnComplete: 100, removeOnFail: 1000 },
    });
    return this.queue;
  }

  private connection(): Redis {
    const connection = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null });
    connection.on('error', (error) => this.logger.warn(`Kuyruk Redis hatası: ${error.message}`));
    this.connections.push(connection);
    return connection;
  }
}
