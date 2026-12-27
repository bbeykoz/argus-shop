import type { Locale, SocialProviderName } from '@argus/types';

export interface AuthorizeInput {
  readonly locale: Locale;
  /** İstemciye geri dönen tek kullanımlık değer (CSRF koruması). */
  readonly state: string;
  /** Kimlik bildirimine (`id_token`) bağlanan değer (tekrar saldırısı koruması). */
  readonly nonce: string;
  /** PKCE: base64url(SHA-256(codeVerifier)) */
  readonly codeChallenge: string;
  readonly redirectUri: string;
}

export interface ExchangeInput {
  readonly code: string;
  readonly codeVerifier: string;
  readonly nonce: string;
  readonly redirectUri: string;
}

/** Sağlayıcının doğruladığı kişi. */
export interface SocialIdentity {
  /** Sağlayıcıdaki değişmez kimlik (`sub`); e-posta değişse de aynı kalır. */
  readonly subject: string;
  readonly email: string | null;
  readonly emailVerified: boolean;
  readonly name: string | null;
}

/**
 * Google / Apple ile giriş (rakip 3a, ADR-0121): OpenID Connect yetki kodu akışı, PKCE ve nonce
 * ile. Gerçek sağlayıcılar proje sahibinin hesaplarıyla bağlanacak; yeni sağlayıcı bu sınıfı
 * genişletir ve `SOCIAL_PROVIDER` ile seçilir.
 */
export abstract class SocialProvider {
  /** Kullanıcının gideceği onay sayfası. */
  abstract authorizeUrl(provider: SocialProviderName, input: AuthorizeInput): string;

  /** Dönüşteki kodu kimliğe çevirir; kod geçersizse `null`. */
  abstract exchange(
    provider: SocialProviderName,
    input: ExchangeInput,
  ): Promise<SocialIdentity | null>;
}
