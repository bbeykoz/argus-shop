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
import { MaintenanceService } from './maintenance.service.js';

export const MAINTENANCE_QUEUE = 'maintenance';

/**
 * Arka plan temizlik kuyruğu (ADR-0086): market başına iki tekrarlanan iş. `sweep` ödenmemiş
 * alımları ve eski bildirimleri, `uploads` kayda bağlanmayan dosyaları temizler. Worker ve
 * planlama yalnızca `JOBS_WORKER_ENABLED=true` olan süreçte.
 */
@Injectable()
export class MaintenanceQueue implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(MaintenanceQueue.name);
  private queue: Queue | undefined;
  private worker: Worker | undefined;
  private readonly connections: Redis[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly maintenance: MaintenanceService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.JOBS_WORKER_ENABLED) return;
    this.worker = new Worker(MAINTENANCE_QUEUE, (job) => this.handle(job), {
      connection: this.connection(),
      concurrency: 1,
    });
    this.worker.on('failed', (job, error) => {
      this.logger.error(`Bakım işi başarısız (${job?.name ?? '?'}): ${error.message}`);
    });
    this.worker.on('error', (error) => this.logger.error(`Worker hatası: ${error.message}`));
    const queue = this.getQueue();
    for (const market of MARKETS) {
      await queue.upsertJobScheduler(
        `maintenance-sweep-${market}`,
        { every: this.env.MAINTENANCE_SWEEP_MINUTES * 60_000 },
        { name: 'sweep', data: { market } },
      );
      await queue.upsertJobScheduler(
        `maintenance-uploads-${market}`,
        { every: this.env.UPLOAD_SWEEP_HOURS * 3_600_000 },
        { name: 'uploads', data: { market } },
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((c) => c.quit().catch(() => undefined)));
  }

  async handle(job: Pick<Job, 'name' | 'data'>): Promise<unknown> {
    const market = (job.data as { market?: Market }).market;
    if (!market || !MARKETS.includes(market)) throw new Error(`Geçersiz iş: ${job.name}`);
    const result =
      job.name === 'sweep'
        ? await this.maintenance.sweep(market)
        : job.name === 'uploads'
          ? await this.maintenance.sweepUploads(market)
          : undefined;
    if (!result) throw new Error(`Geçersiz iş: ${job.name}`);
    if (Object.values(result).some((count) => count > 0)) {
      this.logger.log(`${job.name} ${market}: ${JSON.stringify(result)}`);
    }
    return result;
  }

  private getQueue(): Queue {
    this.queue ??= new Queue(MAINTENANCE_QUEUE, {
      connection: this.connection(),
      defaultJobOptions: { removeOnComplete: true, removeOnFail: true },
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
