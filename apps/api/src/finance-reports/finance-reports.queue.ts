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
import { FinanceReportsService } from './finance-reports.service.js';

export const REPORTS_QUEUE = 'finance-reports';
const BUILD_ATTEMPTS = 3;
/** Süresi dolan rapor dosyalarının taranma aralığı. */
const SWEEP_EVERY_MS = 6 * 60 * 60_000;

interface BuildJob {
  readonly market: Market;
  readonly id: string;
}

/**
 * Rapor üretim kuyruğu (ADR-0054). Kuyruk ilk işte bağlanır; worker ve periyodik silme yalnızca
 * `JOBS_WORKER_ENABLED=true` süreçte. İş kimliği rapor kimliğinden: aynı rapor iki kez girmez.
 * Son denemede de düşen rapor `FAILED` olur.
 */
@Injectable()
export class FinanceReportsQueue implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(FinanceReportsQueue.name);
  private queue: Queue | undefined;
  private worker: Worker | undefined;
  private readonly connections: Redis[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly reports: FinanceReportsService,
  ) {}

  async enqueue(market: Market, id: string): Promise<void> {
    await this.getQueue().add('build', { market, id } satisfies BuildJob, {
      jobId: `report-${market}-${id}`,
    });
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.JOBS_WORKER_ENABLED) return;
    this.worker = new Worker(REPORTS_QUEUE, (job) => this.handle(job), {
      connection: this.connection(),
      concurrency: 1,
    });
    this.worker.on('failed', (job, error) => {
      this.logger.error(`İş başarısız (${job?.name ?? '?'}): ${error.message}`);
      if (job?.name === 'build' && job.attemptsMade >= BUILD_ATTEMPTS) {
        const data = job.data as BuildJob;
        void this.reports.markFailed(data.market, data.id, error.message);
      }
    });
    this.worker.on('error', (error) => this.logger.error(`Worker hatası: ${error.message}`));
    await this.getQueue().upsertJobScheduler(
      'finance-reports-sweep',
      { every: SWEEP_EVERY_MS },
      { name: 'sweep' },
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((c) => c.quit().catch(() => undefined)));
  }

  async handle(job: Pick<Job, 'name' | 'data'>): Promise<unknown> {
    switch (job.name) {
      case 'build': {
        const data = job.data as BuildJob;
        return this.reports.process(data.market, data.id);
      }
      case 'sweep':
        return this.reports.sweep();
      default:
        throw new Error(`Bilinmeyen iş: ${job.name}`);
    }
  }

  private getQueue(): Queue {
    this.queue ??= new Queue(REPORTS_QUEUE, {
      connection: this.connection(),
      defaultJobOptions: {
        attempts: BUILD_ATTEMPTS,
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
