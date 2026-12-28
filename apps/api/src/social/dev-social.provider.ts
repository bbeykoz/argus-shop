import { createHash, timingSafeEqual } from 'node:crypto';
import type { Market, SocialProviderName } from '@argus/types';
import { z } from 'zod';
import { normalizeEmail } from '../crypto/normalize.js';
import type { PiiCrypto } from '../crypto/pii-crypto.service.js';
import {
  SocialProvider,
  type AuthorizeInput,
  type ExchangeInput,
  type SocialIdentity,
} from './social-provider.js';

const CODE_TTL_MS = 5 * 60_000;

const payloadSchema = z.object({
  provider: z.string(),
  email: z.string(),
  name: z.string().nullable(),
  emailVerified: z.boolean(),
  nonce: z.string(),
  codeChallenge: z.string(),
  expiresAt: z.number(),
});

export interface DevConsent {
  readonly provider: SocialProviderName;
  readonly email: string;
  readonly name: string | null;
  readonly emailVerified: boolean;
  readonly nonce: string;
  readonly codeChallenge: string;
}

export const pkceChallenge = (verifier: string): string =>
  createHash('sha256').update(verifier).digest('base64url');

const same = (a: string, b: string): boolean => {
  const [left, right] = [Buffer.from(a), Buffer.from(b)];
  return left.length === right.length && timingSafeEqual(left, right);
};

/**
 * Geliştirme taklidi: onay sayfası sitenin içindedir (`/dev-social/{provider}`), kişi e-postasını
 * orada yazar. Durum tutmaz; kod, onay bilgisinin şifreli halidir. Nonce ve PKCE gerçek
 * sağlayıcıdaki gibi denetlenir, akışın tamamı yerelde denenebilir.
 */
export class DevSocialProvider extends SocialProvider {
  constructor(
    private readonly pii: PiiCrypto,
    private readonly keyMarket: Market,
    private readonly clock: () => Date = () => new Date(),
  ) {
    super();
  }

  authorizeUrl(provider: SocialProviderName, input: AuthorizeInput): string {
    const url = new URL(`/${input.locale}/dev-social/${provider}`, input.redirectUri);
    url.searchParams.set('state', input.state);
    url.searchParams.set('nonce', input.nonce);
    url.searchParams.set('challenge', input.codeChallenge);
    return url.href;
  }

  /** Onay sayfasındaki "devam et": dönüşte kullanılacak kodu üretir. */
  consent(input: DevConsent): string {
    const payload = { ...input, expiresAt: this.clock().getTime() + CODE_TTL_MS };
    return Buffer.from(this.pii.encrypt(this.keyMarket, JSON.stringify(payload))).toString(
      'base64url',
    );
  }

  async exchange(
    provider: SocialProviderName,
    input: ExchangeInput,
  ): Promise<SocialIdentity | null> {
    const payload = this.read(input.code);
    if (
      !payload ||
      payload.provider !== provider ||
      payload.expiresAt <= this.clock().getTime() ||
      !same(payload.nonce, input.nonce) ||
      !same(payload.codeChallenge, pkceChallenge(input.codeVerifier))
    ) {
      return null;
    }
    return {
      subject: `dev:${normalizeEmail(payload.email)}`,
      email: payload.email,
      emailVerified: payload.emailVerified,
      name: payload.name,
    };
  }

  private read(code: string): z.output<typeof payloadSchema> | null {
    try {
      const text = this.pii.decrypt(this.keyMarket, Buffer.from(code, 'base64url').toString());
      return payloadSchema.parse(JSON.parse(text));
    } catch {
      return null;
    }
  }
}
