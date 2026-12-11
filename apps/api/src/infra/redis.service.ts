import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import { ENV, type Env } from '../config/env.js';

/** Paylaşılan Redis bağlantısı (önbellek, rate limit, BullMQ için ileride). */
@Injectable()
export class RedisService implements OnModuleDestroy {
  readonly client: Redis;

  constructor(@Inject(ENV) env: Env) {
    this.client = new Redis(env.REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 2_000,
    });
    // Bağlantı hataları health check'te raporlanır; işlenmemiş olay olarak süreci düşürmesin.
    this.client.on('error', () => undefined);
  }

  private connecting: Promise<void> | undefined;

  /**
   * Bağlantı yoksa açar ve istemciyi verir. Çevrimdışı kuyruk kapalı olduğu için Redis
   * erişilemezken komutlar beklemeden hata verir (hızlı başarısızlık).
   */
  async ready(): Promise<Redis> {
    if (this.client.status === 'wait' || this.client.status === 'end') {
      this.connecting ??= this.client.connect().finally(() => {
        this.connecting = undefined;
      });
    }
    // Eşzamanlı çağıranlar da aynı bağlantı denemesini bekler ("connecting" durumunda komut
    // çevrimdışı kuyruk kapalı olduğu için hemen düşerdi).
    if (this.connecting) await this.connecting;
    return this.client;
  }

  async ping(): Promise<void> {
    const reply = await (await this.ready()).ping();
    if (reply !== 'PONG') throw new Error(`Beklenmeyen Redis yanıtı: ${reply}`);
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client.status !== 'end' && this.client.status !== 'wait') await this.client.quit();
  }
}
