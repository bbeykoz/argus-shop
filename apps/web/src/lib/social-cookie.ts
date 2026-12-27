import { SOCIAL_PROVIDERS } from '@argus/types';
import { z } from 'zod';

/**
 * Google / Apple ile girişin iki kısa ömürlü çerezi (rakip 3a, ADR-0121). `state`: sağlayıcıya
 * giden tarayıcıyı tanır; dönüşteki `state` buradakiyle aynı değilse giriş başkasının başlattığı
 * bir akıştır ve reddedilir. `ticket`: üyelik veya bağlama formunu bekleyen doğrulanmış kişi.
 */
const STATE_SECONDS = 10 * 60;

const stateSchema = z.object({
  state: z.string().min(10).max(100),
  next: z.string().max(500).optional(),
  invite: z.string().max(40).optional(),
});
export type SocialState = z.output<typeof stateSchema>;

const ticketSchema = z.object({
  ticket: z.string().min(10).max(100),
  step: z.enum(['signup', 'link']),
  provider: z.enum(SOCIAL_PROVIDERS),
  email: z.string().max(254),
  name: z.string().max(200).nullable(),
  hasPassword: z.boolean(),
  next: z.string().max(500).optional(),
  invite: z.string().max(40).optional(),
});
export type SocialTicket = z.output<typeof ticketSchema>;

export function socialCookieNames(secure: boolean) {
  const prefix = secure ? '__Host-' : '';
  return { state: `${prefix}argus_social`, ticket: `${prefix}argus_social_ticket` };
}

function parse<T>(schema: z.ZodType<T>, value: string | undefined): T | undefined {
  if (!value) return undefined;
  try {
    const result = schema.safeParse(JSON.parse(value));
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
}

export const parseSocialState = (value: string | undefined) => parse(stateSchema, value);
export const parseSocialTicket = (value: string | undefined) => parse(ticketSchema, value);

function cookie(name: string, secure: boolean, value: string, maxAge: number) {
  return {
    name,
    value,
    // `lax`: sağlayıcıdan üst düzey yönlendirmeyle dönüşte çerez gelir, gömülü istekte gelmez.
    options: { httpOnly: true, secure, sameSite: 'lax' as const, path: '/', maxAge },
  };
}

export function socialStateCookie(secure: boolean, state: SocialState | null) {
  const value = state ? JSON.stringify(state) : '';
  return cookie(socialCookieNames(secure).state, secure, value, state ? STATE_SECONDS : 0);
}

export function socialTicketCookie(secure: boolean, ticket: SocialTicket | null, expiresIn = 0) {
  const value = ticket ? JSON.stringify(ticket) : '';
  return cookie(socialCookieNames(secure).ticket, secure, value, ticket ? expiresIn : 0);
}

/** Sağlayıcı adları marka adıdır, çevrilmez. */
export const SOCIAL_LABELS = { google: 'Google', apple: 'Apple' } as const;
