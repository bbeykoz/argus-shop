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
import { previousPeriod } from './invoice-period.js';
import { InvoicesService } from './invoices.service.js';

export const INVOICES_QUEUE = 'invoices';
const ISSUE_ATTEMPTS = 5;
/** Her ayın 1'i, yerel saatle 04:00: önceki ayın faturaları. */
const MONTHLY_PATTERN = '0 4 1 * *';

interface RunJob {
  readonly market: Market;
  /** Boşsa işin çalıştığı andaki önceki ay. */
  readonly period?: string;
}

interface IssueJob {
  readonly market: Market;
  readonly id: string;
}

/**
 * Fatura kuyruğu (ADR-0055). Aylık dönem işi market başına, marketin saat diliminde planlanır;
 * her fatura ayrı kesim işidir (sağlayıcı geçici hatasında üstel geri çekilmeyle yeniden denenir,
 * son denemede `FAILED`). Worker ve planlama yalnızca `JOBS_WORKER_ENABLED=true` süreçte.
 */
@Injectable()
export class InvoicesQueue implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(InvoicesQueue.name);
  private queue: Queue | undefined;
  private worker: Worker | undefined;
  private readonly connections: Redis[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly invoices: InvoicesService,
  ) {}

  /** Kesim işleri; `retry` yeniden denemede yeni iş kimliği verir (eski iş kayıtta kalır). */
  async enqueueIssue(market: Market, ids: readonly string[], retry = false): Promise<void> {
    if (ids.length === 0) return;
    const suffix = retry ? `-retry-${Date.now()}` : '';
    await this.getQueue().addBulk(
      ids.map((id) => ({
        name: 'issue',
        data: { market, id } satisfies IssueJob,
        opts: { jobId: `invoice-${market}-${id}${suffix}` },
      })),
    );
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.JOBS_WORKER_ENABLED) return;
    this.worker = new Worker(INVOICES_QUEUE, (job) => this.handle(job), {
      connection: this.connection(),
      concurrency: 2,
    });
    this.worker.on('failed', (job, error) => {
      this.logger.error(`İş başarısız (${job?.name ?? '?'}): ${error.message}`);
      if (job?.name === 'issue' && job.attemptsMade >= ISSUE_ATTEMPTS) {
        const data = job.data as IssueJob;
        void this.invoices.markFailed(data.market, data.id, error.message);
      }
    });
    this.worker.on('error', (error) => this.logger.error(`Worker hatası: ${error.message}`));
    for (const market of MARKETS) {
      await this.getQueue().upsertJobScheduler(
        `invoices-monthly-${market}`,
        { pattern: MONTHLY_PATTERN, tz: getMarketConfig(market).timeZone },
        { name: 'run', data: { market } satisfies RunJob },
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((c) => c.quit().catch(() => undefined)));
  }

  async handle(job: Pick<Job, 'name' | 'data'>, now = new Date()): Promise<unknown> {
    switch (job.name) {
      case 'run': {
        const data = job.data as RunJob;
        const period = data.period ?? previousPeriod(now, getMarketConfig(data.market).timeZone);
        const ids = await this.invoices.runPeriod(data.market, period, now);
        await this.enqueueIssue(data.market, ids);
        return ids.length;
      }
      case 'issue': {
        const data = job.data as IssueJob;
        return this.invoices.issue(data.market, data.id);
      }
      default:
        throw new Error(`Bilinmeyen iş: ${job.name}`);
    }
  }

  private getQueue(): Queue {
    this.queue ??= new Queue(INVOICES_QUEUE, {
      connection: this.connection(),
      defaultJobOptions: {
        attempts: ISSUE_ATTEMPTS,
        backoff: { type: 'exponential', delay: 60_000 },
        removeOnComplete: 5000,
        removeOnFail: 10000,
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
