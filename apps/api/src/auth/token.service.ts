import { createHash, randomBytes } from 'node:crypto';
import { decodeId, encodeId, isMarket, type Market } from '@argus/types';
import { Inject, Injectable } from '@nestjs/common';
import { jwtVerify, SignJWT } from 'jose';
import { ENV, type Env } from '../config/env.js';
import type { AuthUser } from './auth.types.js';

const AUDIENCE = 'argus';
const ALGORITHM = 'HS256';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const OPAQUE = /^([a-z]{2})\.([\w-]{43})$/;

export interface OpaqueToken {
  /** İstemciye verilen değer: `<market>.<256 bit base64url>` */
  readonly token: string;
  /** Veritabanında saklanan SHA-256 özeti */
  readonly hash: string;
}

/** Rastgele 256 bitlik değerin tuzsuz SHA-256 özeti yeterlidir (sözlük saldırısı uygulanamaz). */
export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('base64url');
}

/**
 * Erişim tokenı: kısa ömürlü JWT (HS256). `sub` = genel kullanıcı kimliği (`tr_<uuid>`),
 * `mkt` = market, `sid` = oturum. Yenileme ve tek kullanımlık tokenlar ise opaktır; yalnızca
 * özetleri saklanır ve market öneki hangi veritabanına bakılacağını söyler (ADR-0005).
 */
@Injectable()
export class TokenService {
  private readonly secret: Uint8Array;

  constructor(@Inject(ENV) private readonly env: Env) {
    this.secret = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
  }

  get accessTtlSeconds(): number {
    return this.env.ACCESS_TOKEN_TTL_SECONDS;
  }

  signAccess(user: Pick<AuthUser, 'userId' | 'market' | 'sessionId'>): Promise<string> {
    return new SignJWT({ mkt: user.market, sid: user.sessionId })
      .setProtectedHeader({ alg: ALGORITHM, typ: 'JWT' })
      .setSubject(encodeId(user.market, user.userId))
      .setIssuer(this.env.JWT_ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(`${this.env.ACCESS_TOKEN_TTL_SECONDS}s`)
      .sign(this.secret);
  }

  /** Geçersiz, süresi dolmuş veya tutarsız tokenda `undefined`. */
  async verifyAccess(token: string): Promise<AuthUser | undefined> {
    try {
      const { payload } = await jwtVerify(token, this.secret, {
        algorithms: [ALGORITHM],
        issuer: this.env.JWT_ISSUER,
        audience: AUDIENCE,
        requiredClaims: ['sub', 'exp', 'iat'],
      });
      const decoded = typeof payload.sub === 'string' ? decodeId(payload.sub) : undefined;
      const { mkt, sid } = payload;
      if (!decoded || mkt !== decoded.market || typeof sid !== 'string' || !UUID.test(sid)) {
        return undefined;
      }
      return {
        userId: decoded.uuid,
        publicId: encodeId(decoded.market, decoded.uuid),
        market: decoded.market,
        sessionId: sid,
      };
    } catch {
      return undefined;
    }
  }

  newOpaqueToken(market: Market): OpaqueToken {
    const token = `${market.toLowerCase()}.${randomBytes(32).toString('base64url')}`;
    return { token, hash: sha256(token) };
  }

  /** Biçim hatalıysa `undefined`; aksi halde marketi ve aranacak özeti verir. */
  parseOpaqueToken(token: string): { market: Market; hash: string } | undefined {
    const match = OPAQUE.exec(token);
    const market = match?.[1]?.toUpperCase();
    if (!match || !isMarket(market)) return undefined;
    return { market, hash: sha256(token) };
  }
}
