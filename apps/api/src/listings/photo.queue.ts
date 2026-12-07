import type { Market } from '@argus/types';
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
import { PhotoProcessor } from './photo-processor.service.js';

export const PHOTO_QUEUE = 'listing-photos';
const ATTEMPTS = 3;

interface PhotoJob {
  readonly market: Market;
  readonly photoId: string;
}

/**
 * Fotoğraf işleme kuyruğu. Kuyruk ilk işte bağlanır; işçi yalnızca `JOBS_WORKER_ENABLED=true`
 * olan süreçte ve `PHOTO_WORKER_CONCURRENCY` eşzamanlılıkla çalışır (görsel işleme CPU yükü).
 * İş kimliği fotoğraf kimliğinden üretilir: aynı fotoğraf iki kez kuyruğa girmez.
 */
@Injectable()
export class PhotoQueue implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(PhotoQueue.name);
  private queue: Queue | undefined;
  private worker: Worker | undefined;
  private readonly connections: Redis[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly processor: PhotoProcessor,
  ) {}

  async enqueue(market: Market, photoId: string): Promise<void> {
    await this.getQueue().add('process', { market, photoId } satisfies PhotoJob, {
      jobId: `photo-${market}-${photoId}`,
    });
  }

  onApplicationBootstrap(): void {
    if (!this.env.JOBS_WORKER_ENABLED) return;
    this.worker = new Worker(PHOTO_QUEUE, (job) => this.handle(job), {
      connection: this.connection(),
      concurrency: this.env.PHOTO_WORKER_CONCURRENCY,
    });
    this.worker.on('failed', (job, error) => {
      this.logger.error(`Fotoğraf işlenemedi: ${error.message}`);
      if (job && job.attemptsMade >= ATTEMPTS) {
        const data = job.data as PhotoJob;
        void this.processor.markFailed(data.market, data.photoId);
      }
    });
    this.worker.on('error', (error) => this.logger.error(`Worker hatası: ${error.message}`));
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((c) => c.quit().catch(() => undefined)));
  }

  private async handle(job: Job): Promise<unknown> {
    if (job.name !== 'process') throw new Error(`Bilinmeyen iş: ${job.name}`);
    const data = job.data as PhotoJob;
    return this.processor.process(data.market, data.photoId);
  }

  private getQueue(): Queue {
    this.queue ??= new Queue(PHOTO_QUEUE, {
      connection: this.connection(),
      defaultJobOptions: {
        attempts: ATTEMPTS,
        backoff: { type: 'exponential', delay: 10_000 },
        removeOnComplete: 1000,
        removeOnFail: 5000,
      },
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
