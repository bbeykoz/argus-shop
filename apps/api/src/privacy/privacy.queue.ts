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
import { PrivacyJobs } from './privacy-jobs.service.js';

export const PRIVACY_QUEUE = 'privacy';
const EXPORT_ATTEMPTS = 3;

interface ExportJob {
  readonly market: Market;
  readonly requestId: string;
}

/**
 * Gizlilik işlerinin BullMQ kuyruğu. Kuyruk ilk işte bağlanır (Redis yokken uygulama açılabilsin).
 * Worker ve periyodik tarama yalnızca `JOBS_WORKER_ENABLED=true` olan süreçte çalışır; iş
 * kimlikleri talep kimliğinden üretildiği için aynı iş iki kez kuyruğa girmez.
 */
@Injectable()
export class PrivacyQueue implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(PrivacyQueue.name);
  private queue: Queue | undefined;
  private worker: Worker | undefined;
  private readonly connections: Redis[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly jobs: PrivacyJobs,
  ) {}

  async enqueueExport(market: Market, requestId: string): Promise<void> {
    await this.getQueue().add('export', { market, requestId } satisfies ExportJob, {
      jobId: `export-${market}-${requestId}`,
    });
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.JOBS_WORKER_ENABLED) return;
    this.worker = new Worker(PRIVACY_QUEUE, (job) => this.handle(job), {
      connection: this.connection(),
      concurrency: 2,
    });
    this.worker.on('failed', (job, error) => {
      this.logger.error(`İş başarısız (${job?.name ?? '?'}): ${error.message}`);
      if (job?.name === 'export' && job.attemptsMade >= EXPORT_ATTEMPTS) {
        const data = job.data as ExportJob;
        void this.jobs.markExportFailed(data.market, data.requestId);
      }
    });
    this.worker.on('error', (error) => this.logger.error(`Worker hatası: ${error.message}`));
    await this.getQueue().upsertJobScheduler(
      'privacy-sweep',
      { every: this.env.PRIVACY_SWEEP_INTERVAL_MINUTES * 60_000 },
      { name: 'sweep' },
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((c) => c.quit().catch(() => undefined)));
  }

  private async handle(job: Job): Promise<unknown> {
    switch (job.name) {
      case 'export': {
        const data = job.data as ExportJob;
        return this.jobs.processExport(data.market, data.requestId);
      }
      case 'sweep':
        return this.jobs.sweep();
      default:
        throw new Error(`Bilinmeyen iş: ${job.name}`);
    }
  }

  private getQueue(): Queue {
    this.queue ??= new Queue(PRIVACY_QUEUE, {
      connection: this.connection(),
      defaultJobOptions: {
        attempts: EXPORT_ATTEMPTS,
        backoff: { type: 'exponential', delay: 30_000 },
        removeOnComplete: 1000,
        removeOnFail: 5000,
      },
    });
    return this.queue;
  }

  /** BullMQ engelleyici komutlar kullanır; her bileşen kendi bağlantısını alır. */
  private connection(): Redis {
    const connection = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null });
    connection.on('error', (error) => this.logger.warn(`Kuyruk Redis hatası: ${error.message}`));
    this.connections.push(connection);
    return connection;
  }
}
