import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import { ENV, type Env } from '../config/env.js';
import { normalizeEmail } from '../crypto/normalize.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { RedisService } from '../infra/redis.service.js';

/**
 * Hatalı denemeyi sayar; eşiğe ulaşınca kilit anahtarı koyar ve sayacı sıfırlar.
 * Dönüş: 1 = bu denemeyle kilitlendi, 0 = değil.
 */
const FAILURE_SCRIPT = `
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
if hits >= tonumber(ARGV[2]) then
  redis.call('SET', KEYS[2], '1', 'EX', ARGV[1])
  redis.call('DEL', KEYS[1])
  return 1
end
return 0
`;

interface Keys {
  readonly accountFail: string;
  readonly accountLock: string;
  readonly ipFail: string;
  readonly ipLock: string;
}

/**
 * Giriş kaba kuvvet koruması (Faz 1 kabul kriteri). Genel rate limit'e ek olarak:
 * - Hesap başına: `LOGIN_MAX_FAILURES_ACCOUNT` hatalı denemede `LOGIN_LOCK_SECONDS` kilit.
 *   Sayaç, kayıtlı olmayan e-postalar için de tutulur (hesap var mı bilgisi sızmaz).
 * - IP başına: `LOGIN_MAX_FAILURES_IP` hatalı denemede kilit (çok hesaba yayılan denemeler).
 *
 * Redis erişilemezse giriş reddedilir (kapalı başarısızlık): koruma olmadan parola denemesine
 * izin verilmez.
 */
@Injectable()
export class LoginGuardService {
  private readonly logger = new Logger(LoginGuardService.name);

  constructor(
    private readonly redis: RedisService,
    private readonly pii: PiiCrypto,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private keys(email: string, ip: string): Keys {
    // Sayaç tüm marketlerde ortak olsun diye sabit (varsayılan) marketin anahtarı kullanılır.
    const market = this.env.DEFAULT_MARKET;
    const account = this.pii.hash(market, 'login', normalizeEmail(email));
    const address = this.pii.hash(market, 'ip', ip);
    return {
      accountFail: `login:fail:acct:${account}`,
      accountLock: `login:lock:acct:${account}`,
      ipFail: `login:fail:ip:${address}`,
      ipLock: `login:lock:ip:${address}`,
    };
  }

  private unavailable(error: unknown): AppException {
    this.logger.error(`Giriş kilidi denetlenemedi: ${String(error)}`);
    return new AppException('common.errors.unavailable', HttpStatus.SERVICE_UNAVAILABLE);
  }

  private locked(seconds: number): AppException {
    return new AppException('auth.errors.locked', HttpStatus.TOO_MANY_REQUESTS, {
      values: { minutes: Math.max(1, Math.ceil(seconds / 60)) },
      headers: { 'Retry-After': String(seconds) },
    });
  }

  /** Kilitliyse 429 fırlatır. */
  async assertAllowed(email: string, ip: string): Promise<void> {
    const keys = this.keys(email, ip);
    let ttls: [number, number];
    try {
      const client = await this.redis.ready();
      ttls = (await Promise.all([client.ttl(keys.accountLock), client.ttl(keys.ipLock)])) as [
        number,
        number,
      ];
    } catch (error) {
      throw this.unavailable(error);
    }
    const remaining = Math.max(...ttls);
    if (remaining > 0) throw this.locked(remaining);
  }

  /** Hatalı denemeyi kaydeder. Bu denemeyle kilitlendiyse `true`. */
  async recordFailure(email: string, ip: string): Promise<boolean> {
    const keys = this.keys(email, ip);
    const window = this.env.LOGIN_LOCK_SECONDS;
    try {
      const client = await this.redis.ready();
      const [account, address] = await Promise.all([
        client.eval(
          FAILURE_SCRIPT,
          2,
          keys.accountFail,
          keys.accountLock,
          window,
          this.env.LOGIN_MAX_FAILURES_ACCOUNT,
        ),
        client.eval(
          FAILURE_SCRIPT,
          2,
          keys.ipFail,
          keys.ipLock,
          window,
          this.env.LOGIN_MAX_FAILURES_IP,
        ),
      ]);
      return account === 1 || address === 1;
    } catch (error) {
      throw this.unavailable(error);
    }
  }

  /** Başarılı girişte hesap sayacını sıfırlar (IP sayacı bilerek sıfırlanmaz). */
  async recordSuccess(email: string, ip: string): Promise<void> {
    const keys = this.keys(email, ip);
    try {
      await (await this.redis.ready()).del(keys.accountFail);
    } catch (error) {
      this.logger.warn(`Giriş sayacı sıfırlanamadı: ${String(error)}`);
    }
  }

  /** Şifre sıfırlandığında hesap kilidini kaldırır. */
  async clearAccount(email: string, ip: string): Promise<void> {
    const keys = this.keys(email, ip);
    try {
      await (await this.redis.ready()).del(keys.accountFail, keys.accountLock);
    } catch (error) {
      this.logger.warn(`Giriş kilidi kaldırılamadı: ${String(error)}`);
    }
  }
}
