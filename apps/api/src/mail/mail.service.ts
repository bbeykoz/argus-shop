import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { createTransport, type Transporter } from 'nodemailer';
import { ENV, type Env } from '../config/env.js';

export interface OutgoingMail {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
  /** Ek başlıklar (ör. bültende `List-Unsubscribe`). */
  readonly headers?: Readonly<Record<string, string>>;
}

export const MAIL_QUEUE = 'mail';
/** Kuyruğa ekleme bu sürede bitmezse (Redis yok) e-posta doğrudan gönderilir. */
export const ENQUEUE_TIMEOUT_MS = 5_000;
const MAIL_ATTEMPTS = 6;

/**
 * SMTP ile e-posta gönderimi (yerelde Mailpit). Gönderim isteği bekletmez: yanıt süresi
 * e-postanın gönderilip gönderilmediğini ele vermesin (hesap var mı bilgisi sızmasın).
 *
 * `MAIL_QUEUE_ENABLED` açıkken e-posta BullMQ kuyruğuna yazılır ve worker süreci yeniden
 * deneyerek gönderir (Faz 4e): süreç çökse de bekleyen e-posta kaybolmaz. Kuyruğa yazılamazsa
 * doğrudan gönderilir. İş verisi gönderilince silinir; başarısız işler 1 gün sonra silinir.
 */
@Injectable()
export class MailService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(MailService.name);
  private readonly transport: Transporter;
  private readonly pending = new Set<Promise<void>>();
  private queue: Queue | undefined;
  private worker: Worker | undefined;
  private readonly connections: Redis[] = [];

  constructor(@Inject(ENV) private readonly env: Env) {
    this.transport = createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } } : {}),
    });
  }

  onApplicationBootstrap(): void {
    if (!this.env.MAIL_QUEUE_ENABLED || !this.env.JOBS_WORKER_ENABLED) return;
    this.worker = new Worker(MAIL_QUEUE, (job) => this.send(job.data as OutgoingMail), {
      connection: this.connection(),
      concurrency: 5,
    });
    // Alıcı adresi loga yazılmaz.
    this.worker.on('failed', (_job, error) =>
      this.logger.error(`E-posta gönderilemedi: ${error.message}`),
    );
    this.worker.on('error', (error) => this.logger.error(`Worker hatası: ${error.message}`));
  }

  async send(mail: OutgoingMail): Promise<void> {
    await this.transport.sendMail({ from: this.env.MAIL_FROM, ...mail });
  }

  /** Arka planda gönderir (kuyruk veya doğrudan); hata loglanır. */
  sendInBackground(mail: OutgoingMail): void {
    const task = (this.env.MAIL_QUEUE_ENABLED ? this.enqueue(mail) : this.send(mail))
      .catch((error: unknown) => {
        this.logger.error(`E-posta gönderilemedi: ${String(error)}`);
      })
      .finally(() => this.pending.delete(task));
    this.pending.add(task);
  }

  private async enqueue(mail: OutgoingMail): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.getQueue().add('send', mail),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('kuyruk zaman aşımı')), ENQUEUE_TIMEOUT_MS);
        }),
      ]);
    } catch (error) {
      this.logger.warn(`E-posta kuyruğa yazılamadı, doğrudan gönderiliyor: ${String(error)}`);
      await this.send(mail);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Bekleyen tüm gönderimler bitene kadar bekler (testler ve kapanış için). */
  async idle(): Promise<void> {
    await Promise.all([...this.pending]);
  }

  async onModuleDestroy(): Promise<void> {
    await this.idle();
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((c) => c.quit().catch(() => undefined)));
    this.transport.close();
  }

  private getQueue(): Queue {
    this.queue ??= new Queue(MAIL_QUEUE, {
      connection: this.connection(),
      defaultJobOptions: {
        attempts: MAIL_ATTEMPTS,
        backoff: { type: 'exponential', delay: 10_000 },
        removeOnComplete: true,
        removeOnFail: { age: 24 * 3600 },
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
