import { LOCALES, SOCIAL_PROVIDERS } from '@argus/types';
import { z } from 'zod';
import { PASSWORD_MAX_LENGTH } from '../auth/password.service.js';

const opaqueToken = z.string().min(10).max(100);
const provider = z.enum(SOCIAL_PROVIDERS);
const deviceName = z.string().trim().min(1).max(100).optional();

export const socialStartSchema = z.strictObject({ provider, locale: z.enum(LOCALES).optional() });

export const socialCompleteSchema = z.strictObject({
  state: opaqueToken,
  code: z.string().min(4).max(4_000),
  deviceName,
});

export const socialRegisterSchema = z.strictObject({
  ticket: opaqueToken,
  displayName: z.string().trim().min(2).max(50),
  acceptTerms: z.literal(true),
  marketingOptIn: z.boolean().optional(),
  inviteCode: z.string().trim().max(40).optional(),
  locale: z.enum(LOCALES).optional(),
  deviceName,
});

export const socialLinkSchema = z.strictObject({
  ticket: opaqueToken,
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  deviceName,
});

export const socialProviderParam = provider;

/** Geliştirme onay sayfası: sağlayıcının kendi ekranının yerine geçer. */
export const devConsentSchema = z.strictObject({
  provider,
  email: z.string().trim().max(254).pipe(z.email()),
  name: z.string().trim().max(50).optional(),
  emailVerified: z.boolean().default(true),
  nonce: z.string().min(10).max(200),
  codeChallenge: z.string().min(10).max(200),
});
