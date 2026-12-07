import { Logger } from '@nestjs/common';
import type { MailService } from '../mail/mail.service.js';
import { SmsProvider } from './sms.provider.js';

export const DEV_SMS_DOMAIN = 'sms.argus.localhost';

/**
 * Geliştirme taklidi: SMS'i gerçek operatöre değil Mailpit'e e-posta olarak gönderir
 * (alıcı: `<numara>@sms.argus.localhost`, arayüz: http://localhost:8025). Üretim modunda
 * yalnızca `ALLOW_DEV_PROVIDERS=true` ile açılır.
 */
export class DevSmsProvider extends SmsProvider {
  private readonly logger = new Logger(DevSmsProvider.name);

  constructor(private readonly mail: MailService) {
    super();
  }

  send(to: string, text: string): Promise<void> {
    const digits = to.replace(/\D/g, '');
    this.logger.debug(`Geliştirme SMS'i Mailpit'e gönderildi (…${digits.slice(-2)})`);
    this.mail.sendInBackground({
      to: `${digits}@${DEV_SMS_DOMAIN}`,
      subject: `SMS ${to}`,
      text,
      html: '',
    });
    return Promise.resolve();
  }
}
