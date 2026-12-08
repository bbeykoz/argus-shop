import { localizedUrl, type LocalizedPage, type NotificationType } from '@argus/config';
import { createTranslator, formatMoney, type MessageKey } from '@argus/i18n';
import {
  encodeId,
  type Currency,
  type Locale,
  type Market,
  type NotificationTarget,
  type NotificationView,
} from '@argus/types';
import { renderEmail, type EmailTemplate, type RenderedEmail } from '../mail/templates.js';
import { categoryOf, isNotificationType } from './channels.js';

/** Sohbet bildirimleri (mesaj, teklif): kimlikler herkese açık biçimde (`tr_<uuid>`). */
export interface ConversationData {
  readonly conversationId: string;
  readonly listingTitle: string;
  readonly from: string;
  readonly amount?: { readonly amountMinor: number; readonly currency: Currency };
}

/** Günlük özetler: e-posta maddeleri oluşturulurken kullanıcının dilinde hazırlanır. */
export interface DigestData {
  readonly count: number;
  readonly items: readonly { readonly text: string; readonly url: string }[];
}

export interface SecurityData {
  readonly device?: string;
}

export type NotificationData = ConversationData | DigestData | SecurityData;

const CONVERSATION_TYPES = new Set<NotificationType>([
  'messageNew',
  'offerReceived',
  'offerCountered',
  'offerAccepted',
  'offerRejected',
]);

export const isConversationType = (type: NotificationType) => CONVERSATION_TYPES.has(type);

/** Sohbet bildiriminin sohbet kimliği (e-posta, okundu denetimi için). */
export function conversationIdOf(type: NotificationType, data: unknown): string | null {
  if (!isConversationType(type)) return null;
  const id = (data as Partial<ConversationData> | null)?.conversationId;
  return typeof id === 'string' ? id : null;
}

const DIGEST_PAGES: Partial<Record<NotificationType, LocalizedPage>> = {
  priceDrop: 'accountFavorites',
  savedSearch: 'accountSavedSearches',
  newSignIn: 'accountSecurity',
  passwordChanged: 'accountSecurity',
};

export function targetOf(type: NotificationType, data: unknown): NotificationTarget {
  const conversationId = conversationIdOf(type, data);
  if (conversationId) return { page: 'conversation', params: { id: conversationId } };
  return { page: DIGEST_PAGES[type] ?? 'account' };
}

export function targetUrl(baseUrl: string, locale: Locale, target: NotificationTarget): string {
  return localizedUrl(baseUrl, locale, target.page as LocalizedPage, undefined, target.params);
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** ICU değerleri; tutar `amount` adıyla dilde biçimlenmiş gelir. */
export function valuesOf(
  type: NotificationType,
  data: unknown,
  locale?: Locale,
): Record<string, string | number> {
  const d = (data ?? {}) as Record<string, unknown>;
  if (isConversationType(type)) {
    const amount = (d as Partial<ConversationData>).amount;
    return {
      from: text(d.from),
      listingTitle: text(d.listingTitle),
      ...(amount && locale ? { amount: formatMoney(amount, locale) } : {}),
    };
  }
  if (type === 'priceDrop' || type === 'savedSearch') return { count: Number(d.count ?? 0) };
  if (type === 'newSignIn') return { device: text(d.device) };
  return {};
}

export interface NotificationRow {
  readonly id: string;
  readonly type: string;
  readonly data: unknown;
  readonly readAt: Date | null;
  readonly createdAt: Date;
}

/** Zil listesi görünümü. Bilinmeyen tür (eski kayıt) null döner. */
export function notificationView(market: Market, row: NotificationRow): NotificationView | null {
  if (!isNotificationType(row.type)) return null;
  const amount = (row.data as Partial<ConversationData> | null)?.amount;
  return {
    id: encodeId(market, row.id),
    type: row.type,
    category: categoryOf(row.type),
    values: valuesOf(row.type, row.data),
    amount: isConversationType(row.type) && amount ? amount : null,
    target: targetOf(row.type, row.data),
    readAt: row.readAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Push başlığı ve metni (uygulama içi metinlerle aynı). */
export function renderPush(locale: Locale, type: NotificationType, data: unknown) {
  const t = createTranslator(locale);
  const values = valuesOf(type, data, locale);
  return {
    title: t(`notifications.types.${type}.title` as MessageKey),
    body: t(`notifications.types.${type}.body` as MessageKey, values),
  };
}

const SMS_TYPES = new Set<NotificationType>([
  'offerReceived',
  'offerCountered',
  'offerAccepted',
  'offerRejected',
]);

/** SMS metni; SMS'i olmayan tür null döner. */
export function renderSms(
  locale: Locale,
  type: NotificationType,
  data: unknown,
  url: string,
): string | null {
  if (!SMS_TYPES.has(type)) return null;
  return createTranslator(locale)(`notifications.sms.${type}` as MessageKey, {
    ...valuesOf(type, data, locale),
    url,
  });
}

const EMAIL_TEMPLATES: Partial<Record<NotificationType, EmailTemplate>> = {
  messageNew: 'messageNew',
  offerReceived: 'offerReceived',
  offerCountered: 'offerCountered',
  offerAccepted: 'offerAccepted',
  offerRejected: 'offerRejected',
  priceDrop: 'priceDrops',
  savedSearch: 'savedSearches',
};

/** Bildirim e-postası; e-postası olmayan tür (güvenlik: akış kendisi gönderir) null döner. */
export function renderNotificationEmail(
  locale: Locale,
  type: NotificationType,
  data: unknown,
  name: string,
  actionUrl: string,
): RenderedEmail | null {
  const template = EMAIL_TEMPLATES[type];
  if (!template) return null;
  const digest = data as Partial<DigestData>;
  return renderEmail(locale, template, {
    name,
    actionUrl,
    values: valuesOf(type, data, locale),
    ...(Array.isArray(digest.items) ? { items: digest.items } : {}),
  });
}
