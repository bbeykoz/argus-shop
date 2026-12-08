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
import { NotificationDeliveryService } from './notification-delivery.service.js';

export const NOTIFICATIONS_QUEUE = 'notifications';
export const DELIVERY_ATTEMPTS = 6;
/** Kuyruğa ekleme bu sürede bitmezse bırakılır; tarama işi sonra yeniden dener. */
const ENQUEUE_TIMEOUT_MS = 3_000;

interface DeliverJob {
  readonly market: Market;
  readonly id: string;
}

/**
 * Bildirim gönderim kuyruğu (ADR-0028). İş kimliği gönderim kaydının kimliğidir; aynı kayıt
 * kuyrukta ikinci kez yer almaz. Worker, 5 dakikada bir tarama (kaybolan işler) ve günlük
 * temizlik yalnızca `JOBS_WORKER_ENABLED=true` olan süreçte çalışır.
 */
@Injectable()
export class NotificationsQueue implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(NotificationsQueue.name);
  private queue: Queue | undefined;
  private worker: Worker | undefined;
  private readonly connections: Redis[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly deliveries: NotificationDeliveryService,
  ) {}

  /** Gönderimi kuyruğa koyar. Hata yutulur: kayıt veritabanında, tarama yeniden dener. */
  async enqueue(market: Market, id: string, delayMs: number): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.getQueue().add('deliver', { market, id } satisfies DeliverJob, {
          jobId: `deliver-${id}`,
          delay: Math.max(0, delayMs),
        }),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('zaman aşımı')), ENQUEUE_TIMEOUT_MS);
        }),
      ]);
    } catch (error) {
      this.logger.warn(`Bildirim kuyruğa yazılamadı (tarama deneyecek): ${String(error)}`);
    } finally {
      clearTimeout(timer);
    }
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.JOBS_WORKER_ENABLED) return;
    this.worker = new Worker(NOTIFICATIONS_QUEUE, (job) => this.handle(job), {
      connection: this.connection(),
      concurrency: 10,
    });
    this.worker.on('failed', (job, error) => {
      this.logger.error(`Bildirim işi başarısız (${job?.name ?? '?'}): ${error.message}`);
      if (job?.name === 'deliver' && job.attemptsMade >= DELIVERY_ATTEMPTS) {
        const data = job.data as DeliverJob;
        void this.deliveries.markFailed(data.market, data.id, error.message);
      }
    });
    this.worker.on('error', (error) => this.logger.error(`Worker hatası: ${error.message}`));
    const queue = this.getQueue();
    for (const market of MARKETS) {
      const tz = getMarketConfig(market).timeZone;
      await queue.upsertJobScheduler(
        `notifications-sweep-${market}`,
        { every: 5 * 60_000 },
        { name: 'sweep', data: { market } },
      );
      await queue.upsertJobScheduler(
        `notifications-cleanup-${market}`,
        { pattern: '30 3 * * *', tz },
        { name: 'cleanup', data: { market } },
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((c) => c.quit().catch(() => undefined)));
  }

  async handle(job: Pick<Job, 'name' | 'data'>): Promise<unknown> {
    const data = job.data as Partial<DeliverJob>;
    if (!data.market || !MARKETS.includes(data.market)) {
      throw new Error(`Geçersiz iş verisi: ${job.name}`);
    }
    switch (job.name) {
      case 'deliver':
        return this.deliveries.deliver(data.market, String(data.id));
      case 'sweep': {
        const overdue = await this.deliveries.overdue(data.market);
        for (const row of overdue) await this.enqueue(data.market, row.id, 0);
        return overdue.length;
      }
      case 'cleanup':
        return this.deliveries.cleanup(data.market);
      default:
        throw new Error(`Bilinmeyen iş: ${job.name}`);
    }
  }

  private getQueue(): Queue {
    this.queue ??= new Queue(NOTIFICATIONS_QUEUE, {
      connection: this.connection(),
      defaultJobOptions: {
        attempts: DELIVERY_ATTEMPTS,
        backoff: { type: 'exponential', delay: 30_000 },
        // Kayıt veritabanında; iş verisi tutulmaz (aynı kimlikle yeniden eklenebilsin).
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
