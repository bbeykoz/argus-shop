import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { ENV, type Env } from '../config/env.js';

export interface OutgoingMail {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

/**
 * SMTP ile e-posta gönderimi (yerelde Mailpit). Gönderim isteği bekletmez: yanıt süresi
 * e-postanın gönderilip gönderilmediğini ele vermesin (hesap var mı bilgisi sızmasın).
 *
 * Teknik borç: kalıcı kuyruk (BullMQ + outbox) Faz 4 bildirim altyapısıyla gelecek; şimdilik
 * süreç kapanırken bekleyen gönderimler tamamlanır, çökmede kaybolabilir.
 */
@Injectable()
export class MailService implements OnModuleDestroy {
  private readonly logger = new Logger(MailService.name);
  private readonly transport: Transporter;
  private readonly pending = new Set<Promise<void>>();

  constructor(@Inject(ENV) private readonly env: Env) {
    this.transport = createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } } : {}),
    });
  }

  async send(mail: OutgoingMail): Promise<void> {
    await this.transport.sendMail({ from: this.env.MAIL_FROM, ...mail });
  }

  /** Arka planda gönderir; hata loglanır (alıcı adresi loga yazılmaz). */
  sendInBackground(mail: OutgoingMail): void {
    const task = this.send(mail)
      .catch((error: unknown) => {
        this.logger.error(`E-posta gönderilemedi: ${String(error)}`);
      })
      .finally(() => this.pending.delete(task));
    this.pending.add(task);
  }

  /** Bekleyen tüm gönderimler bitene kadar bekler (testler ve kapanış için). */
  async idle(): Promise<void> {
    await Promise.all([...this.pending]);
  }

  async onModuleDestroy(): Promise<void> {
    await this.idle();
    this.transport.close();
  }
}
