import type { LegalDocumentType, Locale, Market } from '@argus/types';

export interface FieldIssue {
  readonly field: string;
  readonly code: string;
}

export interface ApiError {
  readonly status: number;
  /** API'nin sabit hata kodu (çeviri anahtarı), ör. `auth.errors.invalidCredentials`. */
  readonly code: string;
  /** İsteğin dilinde, kullanıcıya gösterilebilir mesaj (API `X-Argus-Locale` ile çevirir). */
  readonly message: string;
  readonly fields?: readonly FieldIssue[];
}

export type ApiResult<T> =
  | { readonly ok: true; readonly status: number; readonly data: T }
  | { readonly ok: false; readonly error: ApiError };

/** `POST /v1/auth/login`, `/login/mfa` ve `/refresh` yanıtı. */
export interface TokenPair {
  readonly tokenType: 'Bearer';
  readonly accessToken: string;
  readonly expiresIn: number;
  readonly refreshToken: string;
  readonly refreshTokenExpiresAt: string;
}

export interface LoginSuccess extends TokenPair {
  readonly user: { readonly id: string; readonly market: Market; readonly locale: Locale };
}

export interface MfaChallenge {
  readonly mfaRequired: true;
  readonly mfaToken: string;
  readonly methods: readonly string[];
  readonly expiresIn: number;
}

export type LoginResponse = LoginSuccess | MfaChallenge;

export function isMfaChallenge(response: LoginResponse): response is MfaChallenge {
  return 'mfaRequired' in response && response.mfaRequired;
}

/** `GET /v1/me`: mobilin kullandığı alanlar. */
export interface Me {
  readonly id: string;
  readonly market: Market;
  readonly locale: Locale;
  readonly email: string;
  readonly emailVerified: boolean;
  readonly phone: string | null;
  readonly phoneVerified: boolean;
  readonly twoFactorEnabled: boolean;
  readonly kycLevel: number;
  readonly status: string;
  /** Süreli yaptırımın bitişi (bant metni, ADR-0075). */
  readonly statusUntil?: string | null;
  readonly pendingConsents?: readonly LegalDocumentType[];
  /** Hesap silme bekleme süresindeyse kalıcı silme tarihi. */
  readonly deletionScheduledFor?: string | null;
  readonly displayName: string | null;
}
