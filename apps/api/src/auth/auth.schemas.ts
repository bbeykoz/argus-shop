import { LOCALES } from '@argus/types';
import { z } from 'zod';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './password.service.js';

const email = z.string().trim().max(254).pipe(z.email());
const password = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);
const opaqueToken = z.string().min(10).max(100);

export const registerSchema = z.strictObject({
  email,
  password,
  displayName: z.string().trim().min(2).max(50),
  /** Kullanım koşulları ve aydınlatma metni onayı zorunlu; sürümüyle `Consent` tablosuna yazılır. */
  acceptTerms: z.literal(true),
  marketingOptIn: z.boolean().optional(),
  /** Arkadaş daveti; tanınmayan kod kaydı engellemez. */
  inviteCode: z.string().trim().max(40).optional(),
  locale: z.enum(LOCALES).optional(),
});

export const loginSchema = z.strictObject({
  email,
  // Girişte yalnızca üst sınır: eski kurallarla belirlenmiş parolalar da girebilsin.
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  deviceName: z.string().trim().min(1).max(100).optional(),
});

export const refreshSchema = z.strictObject({ refreshToken: opaqueToken });
export const tokenSchema = z.strictObject({ token: opaqueToken });
export const emailSchema = z.strictObject({ email });
export const resetPasswordSchema = z.strictObject({ token: opaqueToken, password });

export const mfaLoginSchema = z.strictObject({
  mfaToken: opaqueToken,
  /** 6 haneli TOTP kodu veya `abcde-23456` biçiminde yedek kod */
  code: z.string().trim().min(6).max(20),
});
