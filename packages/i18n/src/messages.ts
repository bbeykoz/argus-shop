import { LOCALES, type Locale } from '@argus/types';
import { MESSAGES, type SourceMessages } from './generated/messages.js';

/** Çeviri ad alanları: locales/{tr,bg,en}/{namespace}.json */
export const NAMESPACES = [
  'common',
  'listing',
  'payment',
  'legal',
  'auth',
  'email',
  'sms',
  'kyc',
  'profile',
  'web',
  'catalog',
  'staff',
  'moderation',
  'admin',
  'messaging',
  'notifications',
  'digital',
  'dispute',
  'risk',
  'penalties',
  'dsa',
  'safety',
  'info',
  'review',
  'question',
  'buyRequest',
  'support',
  'settings',
  'mobile',
] as const;
export type Namespace = (typeof NAMESPACES)[number];

/** Türkçe dosyalar kaynak dildir; diğer diller aynı yapıda olmak zorundadır (i18n:check). */
export type Messages = SourceMessages;

type Leaves<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${Prefix}${K}` : Leaves<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

/** `common.hello`, `common.market.TR` gibi tüm geçerli çeviri anahtarları. */
export type MessageKey = Leaves<Messages>;

export function getMessages(locale: Locale): Messages {
  return MESSAGES[locale];
}

export const SUPPORTED_LOCALES = LOCALES;
