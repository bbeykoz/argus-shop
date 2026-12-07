import { Injectable, Logger } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';
import { RedisService } from '../infra/redis.service.js';

/**
 * Atomik sayaç + blok anahtarı. Blok sürerken sayaç artmaz; blok başlarken sayaç sıfırlanır
 * (bellek içi `ThrottlerStorageService` ile aynı davranış).
 * Dönüş: [isabet, pencere bitişine ms, blokta mı (0/1), blok bitişine ms]
 */
const SCRIPT = `
local blockTtl = redis.call('PTTL', KEYS[2])
if blockTtl > 0 then
  return {tonumber(ARGV[2]) + 1, blockTtl, 1, blockTtl}
end
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
if hits > tonumber(ARGV[2]) then
  redis.call('SET', KEYS[2], '1', 'PX', ARGV[3])
  redis.call('DEL', KEYS[1])
  return {hits, ttl, 1, tonumber(ARGV[3])}
end
return {hits, ttl, 0, 0}
`;

const PREFIX = 'thr:';

type ThrottlerStorageRecord = Awaited<ReturnType<ThrottlerStorage['increment']>>;

/**
 * Birden çok API örneği arasında paylaşılan rate limit sayacı. `@nest-lab/throttler-storage-redis`
 * NestJS 12'yi desteklemediği için burada.
 *
 * Redis erişilemezse istek geçirilir (genel rate limit kullanılabilirliği düşürmesin); giriş
 * denemesi kilidi ise `LoginGuardService` içinde ayrıca ve kapalı başarısızlıkla uygulanır.
 */
@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly logger = new Logger(RedisThrottlerStorage.name);

  constructor(private readonly redis: RedisService) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const base = `${PREFIX}${throttlerName}:${key}`;
    try {
      const client = await this.redis.ready();
      const [hits, ttlMs, blocked, blockMs] = (await client.eval(
        SCRIPT,
        2,
        `${base}:hits`,
        `${base}:block`,
        ttl,
        limit,
        blockDuration,
      )) as [number, number, number, number];
      return {
        totalHits: hits,
        timeToExpire: Math.max(0, Math.ceil(ttlMs / 1000)),
        isBlocked: blocked === 1,
        timeToBlockExpire: Math.max(0, Math.ceil(blockMs / 1000)),
      };
    } catch (error) {
      this.logger.warn(`Rate limit sayacı kullanılamadı, istek geçirildi: ${String(error)}`);
      return { totalHits: 0, timeToExpire: 0, isBlocked: false, timeToBlockExpire: 0 };
    }
  }
}
