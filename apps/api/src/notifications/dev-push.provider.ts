import { Logger } from '@nestjs/common';
import {
  PushProvider,
  type PushMessage,
  type PushResult,
  type PushTarget,
} from './push.provider.js';

/**
 * Geliştirme taklidi: push gönderilmez, yalnızca loglanır (token ve metin loga yazılmaz).
 * Üretim modunda yalnızca `ALLOW_DEV_PROVIDERS=true` ile açılır.
 */
export class DevPushProvider extends PushProvider {
  private readonly logger = new Logger(DevPushProvider.name);
  readonly sent: { target: PushTarget; message: PushMessage }[] = [];

  send(target: PushTarget, message: PushMessage): Promise<PushResult> {
    this.logger.debug(`Geliştirme push'u (${target.platform})`);
    this.sent.push({ target, message });
    // Bellek sınırsız büyümesin: yalnızca son kayıtlar (testler ve yerel inceleme).
    if (this.sent.length > 100) this.sent.shift();
    return Promise.resolve('sent');
  }
}
