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
import { DatabaseRouter } from '../infra/database-router.js';
import { VideoProcessor } from './video-processor.service.js';

export const VIDEO_QUEUE = 'listing-videos';
const ATTEMPTS = 2;
const REQUEUE_EVERY_MS = 15 * 60_000;
const STUCK_AFTER_MS = 30 * 60_000;

interface VideoJob {
  readonly market: Market;
  readonly videoId: string;
}

/**
 * Video kuyruğu (rakip 3b, ADR-0123). Dönüştürme işlemciyi yorar: sunucuda aynı anda tek video.
 * İş kimliği video kimliğidir; aynı video iki kez kuyruğa girmez.
 */
@Injectable()
export class VideoQueue implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(VideoQueue.name);
  private queue: Queue | undefined;
  private worker: Worker | undefined;
  private readonly connections: Redis[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly databases: DatabaseRouter,
    private readonly processor: VideoProcessor,
  ) {}

  async enqueue(market: Market, videoId: string): Promise<void> {
    await this.getQueue().add('process', { market, videoId } satisfies VideoJob, {
      jobId: `video-${market}-${videoId}`,
    });
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.JOBS_WORKER_ENABLED) return;
    this.worker = new Worker(VIDEO_QUEUE, (job) => this.handle(job), {
      connection: this.connection(),
      concurrency: 1,
    });
    this.worker.on('failed', (job, error) => {
      this.logger.error(`Video işlenemedi: ${error.message}`);
      if (job?.name === 'process' && job.attemptsMade >= ATTEMPTS) {
        const { market, videoId } = job.data as VideoJob;
        void this.processor.markFailed(market, videoId);
      }
    });
    this.worker.on('error', (error) => this.logger.error(`Worker hatası: ${error.message}`));
    await this.getQueue().upsertJobScheduler(
      'listing-videos-requeue',
      { every: REQUEUE_EVERY_MS },
      { name: 'requeue' },
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((c) => c.quit().catch(() => undefined)));
  }

  async handle(job: Pick<Job, 'name' | 'data'>): Promise<unknown> {
    if (job.name === 'requeue') return this.requeueStuck();
    if (job.name !== 'process') throw new Error(`Bilinmeyen iş: ${job.name}`);
    const { market, videoId } = job.data as VideoJob;
    return this.processor.process(market, videoId);
  }

  /** Kuyruğa alınamamış videolar (kayıt yazıldı, Redis yanıt vermedi). */
  async requeueStuck(now = new Date()): Promise<number> {
    let count = 0;
    for (const market of MARKETS) {
      const stuck = await this.databases.db(market).listingVideo.findMany({
        where: {
          status: 'PROCESSING',
          updatedAt: { lt: new Date(now.getTime() - STUCK_AFTER_MS) },
        },
        select: { id: true },
        take: 100,
      });
      for (const { id } of stuck) await this.enqueue(market, id);
      count += stuck.length;
    }
    return count;
  }

  private getQueue(): Queue {
    this.queue ??= new Queue(VIDEO_QUEUE, {
      connection: this.connection(),
      defaultJobOptions: {
        attempts: ATTEMPTS,
        backoff: { type: 'exponential', delay: 30_000 },
        removeOnComplete: 100,
        removeOnFail: 1000,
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
