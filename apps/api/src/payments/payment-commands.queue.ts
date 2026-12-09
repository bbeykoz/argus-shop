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
import { getMarketConfig } from '@argus/config';
import { PaymentCommandsService } from './payment-commands.service.js';
import { ReconciliationService } from './reconciliation.service.js';

export const PAYMENT_COMMANDS_QUEUE = 'payment-commands';
export const COMMAND_ATTEMPTS = 8;
const ENQUEUE_TIMEOUT_MS = 3_000;

interface CommandJob {
  readonly market: Market;
  readonly id: string;
}

/**
 * Kuruluş komut kuyruğu (ADR-0031). İş kimliği komut kimliğidir. Kaybolan işleri tarama yeniden
 * ekler. Worker yalnızca `JOBS_WORKER_ENABLED=true` olan süreçte çalışır.
 */
@Injectable()
export class PaymentCommandsQueue implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(PaymentCommandsQueue.name);
  private queue: Queue | undefined;
  private worker: Worker | undefined;
  private readonly connections: Redis[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly commands: PaymentCommandsService,
    private readonly reconciliation: ReconciliationService,
  ) {}

  /** Komutu kuyruğa koyar. Hata yutulur: kayıt veritabanında, tarama yeniden dener. */
  enqueue(market: Market, id: string): Promise<void> {
    return this.add('execute', market, id, `command-${id}`);
  }

  /** Para çekmeyi kuyruğa koyar (ADR-0034). */
  enqueuePayout(market: Market, id: string): Promise<void> {
    return this.add('payout', market, id, `payout-${id}`);
  }

  private async add(name: string, market: Market, id: string, jobId: string): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.getQueue().add(name, { market, id } satisfies CommandJob, { jobId }),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('zaman aşımı')), ENQUEUE_TIMEOUT_MS);
        }),
      ]);
    } catch (error) {
      this.logger.warn(`Kuruluş komutu kuyruğa yazılamadı (tarama deneyecek): ${String(error)}`);
    } finally {
      clearTimeout(timer);
    }
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.JOBS_WORKER_ENABLED) return;
    this.worker = new Worker(PAYMENT_COMMANDS_QUEUE, (job) => this.handle(job), {
      connection: this.connection(),
      concurrency: 5,
    });
    this.worker.on('failed', (job, error) => {
      this.logger.error(`Kuruluş komutu işi başarısız (${job?.name ?? '?'}): ${error.message}`);
      if (job && job.attemptsMade >= COMMAND_ATTEMPTS) {
        const data = job.data as CommandJob;
        if (job.name === 'execute')
          void this.commands.markFailed(data.market, data.id, error.message);
        if (job.name === 'payout')
          void this.commands.failPayout(data.market, data.id, error.message);
      }
    });
    this.worker.on('error', (error) => this.logger.error(`Worker hatası: ${error.message}`));
    const queue = this.getQueue();
    for (const market of MARKETS) {
      await queue.upsertJobScheduler(
        `payment-commands-sweep-${market}`,
        { every: this.env.PAYMENT_COMMAND_SWEEP_MINUTES * 60_000 },
        { name: 'sweep', data: { market } },
      );
      // Günlük mutabakat, market saatiyle (ADR-0034).
      const { timeZone, payments } = getMarketConfig(market);
      await queue.upsertJobScheduler(
        `reconciliation-${market}`,
        { pattern: `0 ${payments.reconciliationHour} * * *`, tz: timeZone },
        { name: 'reconcile', data: { market }, opts: { attempts: 3 } },
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((c) => c.quit().catch(() => undefined)));
  }

  async handle(job: Pick<Job, 'name' | 'data'>): Promise<unknown> {
    const data = job.data as Partial<CommandJob>;
    if (!data.market || !MARKETS.includes(data.market)) {
      throw new Error(`Geçersiz iş verisi: ${job.name}`);
    }
    switch (job.name) {
      case 'execute':
        return this.commands.execute(data.market, String(data.id));
      case 'payout':
        return this.commands.executePayout(data.market, String(data.id));
      case 'sweep': {
        const overdue = await this.commands.overdue(data.market);
        for (const row of overdue) await this.enqueue(data.market, row.id);
        const payouts = await this.commands.overduePayouts(data.market);
        for (const row of payouts) await this.enqueuePayout(data.market, row.id);
        return overdue.length + payouts.length;
      }
      case 'reconcile':
        return this.reconciliation.run(data.market);
      default:
        throw new Error(`Bilinmeyen iş: ${job.name}`);
    }
  }

  private getQueue(): Queue {
    this.queue ??= new Queue(PAYMENT_COMMANDS_QUEUE, {
      connection: this.connection(),
      defaultJobOptions: {
        attempts: COMMAND_ATTEMPTS,
        backoff: { type: 'exponential', delay: 30_000 },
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
