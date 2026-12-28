import type { Market, SocialProviderName } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { RedisService } from '../infra/redis.service.js';
import { TokenService } from '../auth/token.service.js';

const STATE_TTL_SECONDS = 10 * 60;
export const TICKET_TTL_SECONDS = 15 * 60;

/** Sağlayıcıya giden kullanıcı: dönüşte kodun aynı istekten geldiği bununla denetlenir. */
export interface SocialState {
  readonly provider: SocialProviderName;
  readonly codeVerifier: string;
  readonly nonce: string;
  readonly redirectUri: string;
}

/** Sağlayıcının doğruladığı, henüz hesaba bağlanmamış kişi. */
export interface SocialTicket {
  readonly provider: SocialProviderName;
  readonly subject: string;
  readonly email: string;
  readonly name: string | null;
}

/**
 * Sosyal girişin iki kısa ömürlü kaydı: sağlayıcıya gidiş (`state`) ve üyelik ya da bağlama
 * adımını bekleyen doğrulanmış kişi (`ticket`). İstemci yalnızca opak anahtarı görür; Redis'te
 * anahtarın özeti ve şifreli içerik durur.
 */
@Injectable()
export class SocialTicketService {
  constructor(
    private readonly redis: RedisService,
    private readonly tokens: TokenService,
    private readonly pii: PiiCrypto,
  ) {}

  createState(market: Market, state: SocialState): Promise<string> {
    return this.write('state', market, state, STATE_TTL_SECONDS);
  }

  /** Tek kullanımlık: okununca silinir. */
  async takeState(token: string): Promise<{ market: Market; state: SocialState } | undefined> {
    const found = await this.read<SocialState>('state', token);
    if (!found) return undefined;
    // Aynı `state` ile gelen iki istekten yalnızca silmeyi başaran devam eder.
    if ((await (await this.client()).del(found.key)) !== 1) return undefined;
    return { market: found.market, state: found.value };
  }

  createTicket(market: Market, ticket: SocialTicket): Promise<string> {
    return this.write('ticket', market, ticket, TICKET_TTL_SECONDS);
  }

  /** Yanlış şifreden sonra yeniden denenebilsin diye okumak silmez; iş bitince `finish`. */
  async ticket(token: string): Promise<{ market: Market; ticket: SocialTicket } | undefined> {
    const found = await this.read<SocialTicket>('ticket', token);
    return found && { market: found.market, ticket: found.value };
  }

  async finish(token: string): Promise<void> {
    const parsed = this.tokens.parseOpaqueToken(token);
    if (parsed) await (await this.client()).del(`social:ticket:${parsed.hash}`);
  }

  private async client() {
    try {
      return await this.redis.ready();
    } catch {
      throw new AppException('common.errors.unavailable', HttpStatus.SERVICE_UNAVAILABLE);
    }
  }

  private async write(
    kind: 'state' | 'ticket',
    market: Market,
    value: unknown,
    ttl: number,
  ): Promise<string> {
    const { token, hash } = this.tokens.newOpaqueToken(market);
    const client = await this.client();
    await client.set(
      `social:${kind}:${hash}`,
      this.pii.encrypt(market, JSON.stringify(value)),
      'EX',
      ttl,
    );
    return token;
  }

  private async read<T>(
    kind: 'state' | 'ticket',
    token: string,
  ): Promise<{ market: Market; key: string; value: T } | undefined> {
    const parsed = this.tokens.parseOpaqueToken(token);
    if (!parsed) return undefined;
    const key = `social:${kind}:${parsed.hash}`;
    const stored = await (await this.client()).get(key);
    if (!stored) return undefined;
    return {
      market: parsed.market,
      key,
      value: JSON.parse(this.pii.decrypt(parsed.market, stored)) as T,
    };
  }
}
