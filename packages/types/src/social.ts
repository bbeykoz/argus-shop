/** Hesaba bağlanabilen giriş sağlayıcıları (rakip 3a, ADR-0121). */
export const SOCIAL_PROVIDERS = ['google', 'apple'] as const;
export type SocialProviderName = (typeof SOCIAL_PROVIDERS)[number];

export const isSocialProvider = (value: unknown): value is SocialProviderName =>
  (SOCIAL_PROVIDERS as readonly unknown[]).includes(value);
