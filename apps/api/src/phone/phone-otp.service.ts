import { randomInt, timingSafeEqual } from 'node:crypto';
import type { Market } from '@argus/types';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import { ENV, type Env } from '../config/env.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { RedisService } from '../infra/redis.service.js';

const DAY_SECONDS = 86_400;

/**
 * Telefon doğrulama kodları (SMS OTP). Kod Redis'te kısa ömürlü tutulur; kodun kendisi değil
 * HMAC özeti saklanır. Sınırlar: kullanıcı başına yeniden gönderme bekleme süresi, numara başına
 * günlük kod sayısı (SMS pompalama dolandırıcılığına karşı), kod başına deneme sayısı.
 */
@Injectable()
export class PhoneOtpService {
  constructor(
    private readonly redis: RedisService,
    private readonly pii: PiiCrypto,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private key(userId: string) {
    return `otp:phone:${userId}`;
  }

  private async client() {
    try {
      return await this.redis.ready();
    } catch {
      throw new AppException('common.errors.unavailable', HttpStatus.SERVICE_UNAVAILABLE);
    }
  }

  private digest(market: Market, userId: string, code: string): Buffer {
    return Buffer.from(this.pii.hash(market, 'otp', `${userId}:${code}`));
  }

  /** Yeni kod üretir ve saklar; kodu döner (SMS ile gönderilmek üzere). */
  async issue(market: Market, userId: string, phone: string): Promise<string> {
    const client = await this.client();
    const cooldownKey = `otp:cool:${userId}`;
    if ((await client.set(cooldownKey, '1', 'EX', this.env.OTP_RESEND_SECONDS, 'NX')) !== 'OK') {
      const seconds = Math.max(1, await client.ttl(cooldownKey));
      throw new AppException('auth.errors.codeCooldown', HttpStatus.TOO_MANY_REQUESTS, {
        values: { seconds },
        headers: { 'Retry-After': String(seconds) },
      });
    }
    const dayKey = `otp:day:${this.pii.hash(market, 'phone', phone)}`;
    const sentToday = await client.incr(dayKey);
    if (sentToday === 1) await client.expire(dayKey, DAY_SECONDS);
    if (sentToday > this.env.OTP_MAX_PER_PHONE_PER_DAY) {
      throw new AppException('auth.errors.codeLimit', HttpStatus.TOO_MANY_REQUESTS);
    }

    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const key = this.key(userId);
    await client
      .multi()
      .del(key)
      .hset(key, {
        code: this.digest(market, userId, code).toString(),
        phone: this.pii.encrypt(market, phone),
        attempts: '0',
      })
      .expire(key, this.env.OTP_TTL_SECONDS)
      .exec();
    return code;
  }

  /** Kod doğruysa kodu siler ve doğrulanan numarayı (E.164) döner. */
  async verify(market: Market, userId: string, code: string): Promise<string> {
    const client = await this.client();
    const key = this.key(userId);
    const stored = await client.hgetall(key);
    if (!stored.code || !stored.phone) {
      throw new AppException('auth.errors.noPendingCode', HttpStatus.BAD_REQUEST);
    }
    const attempts = await client.hincrby(key, 'attempts', 1);
    const expected = Buffer.from(stored.code);
    const actual = this.digest(market, userId, code);
    const valid =
      attempts <= this.env.OTP_MAX_ATTEMPTS &&
      expected.length === actual.length &&
      timingSafeEqual(expected, actual);
    if (!valid) {
      if (attempts >= this.env.OTP_MAX_ATTEMPTS) await client.del(key);
      throw new AppException('auth.errors.invalidCode', HttpStatus.BAD_REQUEST);
    }
    await client.del(key);
    return this.pii.decrypt(market, stored.phone);
  }
}
