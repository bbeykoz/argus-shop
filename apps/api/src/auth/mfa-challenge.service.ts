import type { Market } from '@argus/types';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import { ENV, type Env } from '../config/env.js';
import { RedisService } from '../infra/redis.service.js';
import { TokenService } from './token.service.js';

export interface MfaChallenge {
  readonly market: Market;
  readonly userId: string;
  readonly deviceName: string | undefined;
}

/**
 * Parolası doğru, ikinci faktörü bekleyen giriş. İstemciye opak bir `mfaToken` verilir;
 * Redis'te kısa ömürlüdür ve deneme sayısı sınırlıdır.
 */
@Injectable()
export class MfaChallengeService {
  constructor(
    private readonly redis: RedisService,
    private readonly tokens: TokenService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private async client() {
    try {
      return await this.redis.ready();
    } catch {
      throw new AppException('common.errors.unavailable', HttpStatus.SERVICE_UNAVAILABLE);
    }
  }

  async create(market: Market, userId: string, deviceName: string | undefined): Promise<string> {
    const { token, hash } = this.tokens.newOpaqueToken(market);
    const key = `mfa:${hash}`;
    await (
      await this.client()
    )
      .multi()
      .hset(key, { userId, deviceName: deviceName ?? '', attempts: '0' })
      .expire(key, this.env.MFA_CHALLENGE_TTL_SECONDS)
      .exec();
    return token;
  }

  /** Bir deneme hakkı kullanır. Süresi dolmuş, geçersiz veya hakkı bitmişse `undefined`. */
  async attempt(token: string): Promise<MfaChallenge | undefined> {
    const parsed = this.tokens.parseOpaqueToken(token);
    if (!parsed) return undefined;
    const client = await this.client();
    const key = `mfa:${parsed.hash}`;
    const stored = await client.hgetall(key);
    if (!stored.userId) return undefined;
    const attempts = await client.hincrby(key, 'attempts', 1);
    if (attempts > this.env.OTP_MAX_ATTEMPTS) {
      await client.del(key);
      return undefined;
    }
    return {
      market: parsed.market,
      userId: stored.userId,
      deviceName: stored.deviceName || undefined,
    };
  }

  async finish(token: string): Promise<void> {
    const parsed = this.tokens.parseOpaqueToken(token);
    if (parsed) await (await this.client()).del(`mfa:${parsed.hash}`);
  }
}
