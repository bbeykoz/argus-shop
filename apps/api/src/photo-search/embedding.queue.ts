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
import { ImageEmbedder } from './image-embedder.js';
import { PhotoEmbeddings } from './photo-embeddings.service.js';

export const EMBEDDING_QUEUE = 'photo-embeddings';

interface EmbeddingJob {
  readonly market: Market;
  readonly photoId: string;
}

/**
 * Görsel özet kuyruğu (rakip 3c, ADR-0124). Arama dizini özetsiz bir vitrin fotoğrafı görünce
 * iş ekler; eski ilanlar yeniden dizinlenirken kendiliğinden sıraya girer. Aynı anda tek iş.
 */
@Injectable()
export class EmbeddingQueue implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(EmbeddingQueue.name);
  private queue: Queue | undefined;
  private worker: Worker | undefined;
  private readonly connections: Redis[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly embedder: ImageEmbedder,
    private readonly embeddings: PhotoEmbeddings,
  ) {}

  /** Arama senkronunu durdurmaz: kuyruk yanıt vermezse ilanın sonraki yazımında denenir. */
  async request(market: Market, photoIds: readonly string[]): Promise<void> {
    if (!this.embedder.available || photoIds.length === 0) return;
    try {
      await this.getQueue().addBulk(
        photoIds.map((photoId) => ({
          name: 'embed',
          data: { market, photoId } satisfies EmbeddingJob,
          opts: { jobId: `embed-${market}-${photoId}` },
        })),
      );
    } catch (error) {
      this.logger.warn(`Görsel özet sıraya alınamadı: ${String(error)}`);
    }
  }

  onApplicationBootstrap(): void {
    if (!this.env.JOBS_WORKER_ENABLED || !this.embedder.available) return;
    this.worker = new Worker(EMBEDDING_QUEUE, (job) => this.handle(job), {
      connection: this.connection(),
      concurrency: 1,
    });
    this.worker.on('failed', (_job, error) =>
      this.logger.error(`Görsel özet işi başarısız: ${error.message}`),
    );
    this.worker.on('error', (error) => this.logger.error(`Worker hatası: ${error.message}`));
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((c) => c.quit().catch(() => undefined)));
  }

  handle(job: Pick<Job, 'name' | 'data'>): Promise<unknown> {
    if (job.name !== 'embed') throw new Error(`Bilinmeyen iş: ${job.name}`);
    const { market, photoId } = job.data as EmbeddingJob;
    return this.embeddings.process(market, photoId);
  }

  private getQueue(): Queue {
    this.queue ??= new Queue(EMBEDDING_QUEUE, {
      connection: this.connection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 30_000 },
        // Biten ve düşen iş kalmaz: aynı fotoğraf gerekirse yeniden sıraya girebilir.
        removeOnComplete: true,
        removeOnFail: true,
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
