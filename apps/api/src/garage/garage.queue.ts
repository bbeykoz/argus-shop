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
import { GarageService } from './garage.service.js';

export const GARAGE_QUEUE = 'garage';
/** Marketin saat diliminde: değerler pazartesi gecesi, hatırlatmalar her sabah. */
const JOBS = { snapshot: '10 5 * * 1', remind: '0 9 * * *' } as const;

interface GarageJob {
  readonly market: Market;
}

/**
 * Garajdaki değerlerin haftalık kaydı ve son gün hatırlatmaları (ADR-0141). İki iş de tekrar
 * çalıştırılabilir: aynı haftanın kaydı yenilenir, gönderilen hatırlatma yeniden gitmez. Worker ve planlama yalnızca `JOBS_WORKER_ENABLED=true` süreçte.
 */
@Injectable()
export class GarageQueue implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(GarageQueue.name);
  private queue: Queue | undefined;
  private worker: Worker | undefined;
  private readonly connections: Redis[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly garage: GarageService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.JOBS_WORKER_ENABLED) return;
    this.worker = new Worker(GARAGE_QUEUE, (job) => this.handle(job), {
      connection: this.connection(),
      concurrency: 1,
    });
    this.worker.on('failed', (job, error) =>
      this.logger.error(`İş başarısız (${job?.name ?? '?'}): ${error.message}`),
    );
    this.worker.on('error', (error) => this.logger.error(`Worker hatası: ${error.message}`));
    this.queue = new Queue(GARAGE_QUEUE, {
      connection: this.connection(),
      defaultJobOptions: {
        // Arama motoru o an kapalıysa hafta boş kalmasın.
        attempts: 5,
        backoff: { type: 'exponential', delay: 60_000 },
        removeOnComplete: 100,
        removeOnFail: 500,
      },
    });
    for (const market of MARKETS) {
      for (const [name, pattern] of Object.entries(JOBS)) {
        await this.queue.upsertJobScheduler(
          `garage-${name}-${market}`,
          { pattern, tz: getMarketConfig(market).timeZone },
          { name, data: { market } satisfies GarageJob },
        );
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((c) => c.quit().catch(() => undefined)));
  }

  async handle(job: Pick<Job, 'name' | 'data'>, now = new Date()): Promise<number> {
    const { market } = job.data as GarageJob;
    if (!MARKETS.includes(market)) throw new Error(`Bilinmeyen market: ${String(market)}`);
    if (job.name === 'snapshot') return this.garage.snapshot(market, now);
    if (job.name === 'remind') return this.garage.remind(market, now);
    throw new Error(`Bilinmeyen iş: ${job.name}`);
  }

  /** BullMQ engelleyici komutlar kullanır; her bileşen kendi bağlantısını alır. */
  private connection(): Redis {
    const connection = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null });
    connection.on('error', (error) => this.logger.warn(`Kuyruk Redis hatası: ${error.message}`));
    this.connections.push(connection);
    return connection;
  }
}
