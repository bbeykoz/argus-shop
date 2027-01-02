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

/** Sipariş bildirimleri (Faz 5g): tutar alıcıya ödediği, satıcıya kazancıdır. */
export interface OrderNotificationData {
  readonly orderId: string;
  readonly listingTitle: string;
  readonly amount: { readonly amountMinor: number; readonly currency: Currency };
  /** Hatırlatmalarda sürenin dolmasına kalan saat. */
  readonly hours?: number;
  /** Dijital siparişte adet (Faz 6b). */
  readonly quantity?: number;
  /** Yeni değerlendirmenin yıldızı (Faz 8i). */
  readonly rating?: number;
  /** Gizlenen yorumun gerekçesi (DSA md. 17, Faz 8m). */
  readonly note?: string;
}

export interface WithdrawalNotificationData {
  readonly withdrawalId: string;
  readonly amount: { readonly amountMinor: number; readonly currency: Currency };
}

/** Aylık komisyon faturası kesildi (Faz 8d): numara, dönem (`AA.YYYY`) ve toplam. */
export interface InvoiceNotificationData {
  readonly invoiceId: string;
  readonly number: string;
  readonly period: string;
  readonly amount: { readonly amountMinor: number; readonly currency: Currency };
}

/** Yaptırım ve itiraz bildirimleri (Faz 7e, DSA md. 17): kodlar ICU `select` ile çevrilir. */
export interface PenaltyNotificationData {
  readonly penaltyId: string;
  readonly level: string;
  readonly reason: string;
  /** Süreli yaptırımın gün sayısı; uyarı ve kalıcı kapatmada 0. */
  readonly days?: number;
  readonly appealDays?: number;
  /** MODERATOR veya AUTOMATED (DSA md. 17/3-c: otomatik karar bildirilir). */
  readonly source?: string;
  /** İtiraz sonucu: UPHELD veya REVOKED. */
  readonly outcome?: string;
}

/** Davet ödülü kuponu (ADR-0120): tutar ve geçerlilik süresi. */
export interface InviteRewardData {
  readonly amount: { readonly amountMinor: number; readonly currency: Currency };
  readonly days: number;
}

/** Kurumsal belge kararı (Faz 8a): APPROVED veya REJECTED; ret gerekçesi doğrulama sayfasında. */
export interface BusinessReviewData {
  readonly decision: string;
}

/**
 * Mağaza aboneliği (Faz 8f): plan kodu, kalan gün, yenileme dönemi (ay), hatırlatmada yenileme
 * türü (`auto`/`manual`), yenileme hatasında neden (`insufficientBalance`/`planUnavailable`).
 */
export interface StoreNotificationData {
  readonly plan: string;
  readonly days?: number;
  readonly months?: number;
  readonly renew?: string;
  readonly reason?: string;
  readonly amount?: { readonly amountMinor: number; readonly currency: Currency };
}

/**
 * Destek talebi (Faz 8j): herkese açık talep kimliği ve gösterilen numara (`D-000123`).
 * Kapanışta kim kapattı (`STAFF`/`AUTO`) ve otomatik kapanmada süre (gün).
 */
export interface SupportNotificationData {
  readonly ticketId: string;
  readonly number: string;
  readonly by?: string;
  readonly days?: number;
}

/** Takip edilenlerin yeni ilan özeti (giydirme d1, ADR-0133): mağaza ve satıcı başına sayı. */
export interface StoreFollowDigestData extends DigestData {
  readonly stores: readonly {
    readonly slug: string;
    readonly name: string;
    readonly count: number;
  }[];
  readonly sellers: readonly {
    readonly id: string;
    readonly name: string;
    readonly count: number;
  }[];
}

/** İlandaki soru (giydirme e3): ilanın adres parçası (`başlık-<uuid>`) ve gizleme gerekçesi. */
export interface QuestionNotificationData {
  readonly listing: string;
  readonly listingTitle: string;
  readonly note?: string;
}

/** Favorilere özel fiyat (ADR-0130): ilanın adres parçası, tutar ve geçerlilik süresi. */
export interface FavoriteOfferData {
  readonly listing: string;
  readonly listingTitle: string;
  readonly amount: { readonly amountMinor: number; readonly currency: Currency };
  readonly hours: number;
}

/** Birlikte seçelim listesine katılan kişi (ADR-0143). */
export interface BoardVoteData {
  readonly board: string;
  readonly boardTitle: string;
  readonly name: string;
}

/** Garajdaki aracın ya da evin yaklaşan son günü (ADR-0141). */
export interface GarageReminderData {
  readonly item: string;
  readonly reminder: string;
  readonly days: number;
}

/** Ev gezme randevusu (ADR-0149); `when` alıcının dilinde yazılmış tarih ve saattir. */
export interface ViewingNotificationData {
  readonly listingTitle: string;
  readonly person: string;
  readonly when: string;
}

/** Tatilden dönen satıcı (ADR-0136): favoriye eklenen ilan ve satıcının adı. */
export interface SellerBackData {
  readonly listing: string;
  readonly listingTitle: string;
  readonly seller: string;
}

/** Alım ilanı (ADR-0134): herkese açık kimliği, başlığı; öneride ilan, gizlemede gerekçe. */
export interface BuyRequestNotificationData {
  readonly requestId: string;
  readonly requestTitle: string;
  readonly listingTitle?: string;
  readonly note?: string;
}

/** İlan videosunun kararı (ADR-0123): rette neden kodu ve moderatörün notu. */
export interface ListingVideoData {
  readonly listing: string;
  readonly listingId: string;
  readonly listingTitle: string;
  readonly code?: string;
  readonly note?: string;
}

export type NotificationData =
  | ListingVideoData
  | ConversationData
  | DigestData
  | StoreFollowDigestData
  | SecurityData
  | OrderNotificationData
  | WithdrawalNotificationData
  | InvoiceNotificationData
  | PenaltyNotificationData
  | BusinessReviewData
  | InviteRewardData
  | StoreNotificationData
  | SupportNotificationData
  | QuestionNotificationData
  | FavoriteOfferData
  | SellerBackData
  | GarageReminderData
  | ViewingNotificationData
  | BoardVoteData
  | BuyRequestNotificationData;

const CONVERSATION_TYPES = new Set<NotificationType>([
  'messageNew',
  'offerReceived',
  'offerCountered',
  'offerAccepted',
  'offerRejected',
]);

const QUESTION_TYPES = new Set<NotificationType>([
  'questionReceived',
  'questionAnswered',
  'questionHidden',
  'questionAnswerRemoved',
]);

/** İlan sayfasında Soru-Cevap sekmesini açan parça. */
const QUESTIONS_HASH = 'tab-questions';
/** İlan sayfasında özel fiyat kutusu. */
const FAVORITE_OFFER_HASH = 'favorite-offer';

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
  garageReminder: 'accountGarage',
  viewingBooked: 'accountViewings',
  viewingCancelled: 'accountViewings',
  viewingReminder: 'accountViewings',
  storeNewListings: 'accountFollowedStores',
  newSignIn: 'accountSecurity',
  passwordChanged: 'accountSecurity',
  withdrawalPaid: 'accountWallet',
  withdrawalRejected: 'accountWallet',
  invoiceIssued: 'accountWallet',
  storeExpiring: 'accountStore',
  storeRenewed: 'accountStore',
  storeRenewalFailed: 'accountStore',
  storeExpired: 'accountStore',
  penaltyApplied: 'accountPenalties',
  appealDecided: 'accountPenalties',
  businessReviewed: 'accountVerification',
  inviteReward: 'accountCoupons',
  buyRequestOffer: 'accountBuyRequests',
  buyRequestHidden: 'accountBuyRequests',
  listingVideoRejected: 'accountListings',
};

export function targetOf(type: NotificationType, data: unknown): NotificationTarget {
  const conversationId = conversationIdOf(type, data);
  if (conversationId) return { page: 'conversation', params: { id: conversationId } };
  const listing = (data as Partial<QuestionNotificationData> | null)?.listing;
  if (QUESTION_TYPES.has(type) && typeof listing === 'string') {
    return { page: 'listing', params: { slug: listing }, hash: QUESTIONS_HASH };
  }
  const requestId = (data as Partial<BuyRequestNotificationData> | null)?.requestId;
  if (type === 'buyRequestOffer' && typeof requestId === 'string') {
    return { page: 'buyRequest', params: { id: requestId } };
  }
  if (type === 'favoriteOffer' && typeof listing === 'string') {
    return { page: 'listing', params: { slug: listing }, hash: FAVORITE_OFFER_HASH };
  }
  const listingId = (data as Partial<ListingVideoData> | null)?.listingId;
  if (type === 'listingVideoRejected' && typeof listingId === 'string') {
    // Yeni video ilanın düzenleme sayfasından yüklenir.
    return { page: 'editListing', params: { id: listingId } };
  }
  const opensListing = type === 'sellerBack' || type === 'listingVideoApproved';
  if (opensListing && typeof listing === 'string') {
    return { page: 'listing', params: { slug: listing } };
  }
  const board = (data as Partial<BoardVoteData> | null)?.board;
  if (type === 'boardVote' && typeof board === 'string') {
    return { page: 'board', params: { token: board } };
  }
  const ticketId = (data as Partial<SupportNotificationData> | null)?.ticketId;
  if (categoryOf(type) === 'support' && typeof ticketId === 'string') {
    return { page: 'accountSupportTicket', params: { id: ticketId } };
  }
  const orderId = (data as Partial<OrderNotificationData> | null)?.orderId;
  if (categoryOf(type) === 'orders' && typeof orderId === 'string') {
    return { page: 'order', params: { id: orderId } };
  }
  return { page: DIGEST_PAGES[type] ?? 'account' };
}

type AmountData = { readonly amountMinor: number; readonly currency: Currency };

/** Bildirimdeki tutar (teklif, sipariş, çekim); yoksa null. */
function amountOf(type: NotificationType, data: unknown): AmountData | null {
  const priced = type === 'inviteReward' || type === 'favoriteOffer';
  if (!isConversationType(type) && categoryOf(type) !== 'orders' && !priced) return null;
  const amount = (data as { amount?: Partial<AmountData> } | null)?.amount;
  return typeof amount?.amountMinor === 'number' && typeof amount.currency === 'string'
    ? (amount as AmountData)
    : null;
}

export function targetUrl(baseUrl: string, locale: Locale, target: NotificationTarget): string {
  const url = localizedUrl(baseUrl, locale, target.page as LocalizedPage, undefined, target.params);
  return target.hash ? `${url}#${target.hash}` : url;
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** ICU değerleri; tutar `amount` adıyla dilde biçimlenmiş gelir. */
export function valuesOf(
  type: NotificationType,
  data: unknown,
  locale?: Locale,
): Record<string, string | number> {
  const d = (data ?? {}) as Record<string, unknown>;
  const amount = amountOf(type, data);
  const money: Record<string, string> =
    amount && locale ? { amount: formatMoney(amount, locale) } : {};
  if (isConversationType(type)) {
    return { from: text(d.from), listingTitle: text(d.listingTitle), ...money };
  }
  if (QUESTION_TYPES.has(type)) {
    return { listingTitle: text(d.listingTitle), note: text(d.note) };
  }
  if (type === 'listingVideoApproved' || type === 'listingVideoRejected') {
    const note = text(d.note);
    return {
      listingTitle: text(d.listingTitle),
      reason: text(d.code),
      note,
      hasNote: note ? 'yes' : 'no',
    };
  }
  if (type === 'buyRequestOffer' || type === 'buyRequestHidden') {
    return {
      requestTitle: text(d.requestTitle),
      listingTitle: text(d.listingTitle),
      note: text(d.note),
    };
  }
  if (categoryOf(type) === 'orders') {
    return {
      listingTitle: text(d.listingTitle),
      ...(typeof d.hours === 'number' ? { hours: d.hours } : {}),
      ...(typeof d.quantity === 'number' ? { quantity: d.quantity } : {}),
      ...(typeof d.rating === 'number' ? { rating: d.rating } : {}),
      ...(typeof d.number === 'string' ? { number: d.number, period: text(d.period) } : {}),
      ...(typeof d.days === 'number' ? { days: d.days } : {}),
      ...(typeof d.months === 'number' ? { months: d.months } : {}),
      ...(typeof d.renew === 'string' ? { renew: d.renew } : {}),
      ...(typeof d.reason === 'string' ? { reason: d.reason } : {}),
      ...(typeof d.note === 'string' ? { note: d.note } : {}),
      ...money,
    };
  }
  if (type === 'inviteReward') {
    return { days: typeof d.days === 'number' ? d.days : 0, ...money };
  }
  if (type === 'favoriteOffer') {
    return {
      listingTitle: text(d.listingTitle),
      hours: typeof d.hours === 'number' ? d.hours : 0,
      ...money,
    };
  }
  if (categoryOf(type) === 'account') {
    return {
      level: text(d.level),
      reason: text(d.reason),
      source: text(d.source),
      outcome: text(d.outcome),
      decision: text(d.decision),
      days: typeof d.days === 'number' ? d.days : 0,
      appealDays: typeof d.appealDays === 'number' ? d.appealDays : 0,
    };
  }
  if (categoryOf(type) === 'support') {
    return {
      number: text(d.number),
      by: text(d.by),
      days: typeof d.days === 'number' ? d.days : 0,
    };
  }
  if (type === 'priceDrop' || type === 'savedSearch' || type === 'storeNewListings')
    return { count: Number(d.count ?? 0) };
  if (type === 'sellerBack') {
    return { seller: text(d.seller), listingTitle: text(d.listingTitle) };
  }
  if (type === 'boardVote') {
    const boardTitle = text(d.boardTitle);
    return { name: text(d.name), boardTitle, hasTitle: boardTitle ? 'yes' : 'no' };
  }
  if (categoryOf(type) === 'viewings') {
    return { listingTitle: text(d.listingTitle), person: text(d.person), when: text(d.when) };
  }
  if (type === 'garageReminder') {
    return {
      item: text(d.item),
      reminder: text(d.reminder),
      days: typeof d.days === 'number' ? d.days : 0,
    };
  }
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
  return {
    id: encodeId(market, row.id),
    type: row.type,
    category: categoryOf(row.type),
    values: valuesOf(row.type, row.data),
    amount: amountOf(row.type, row.data),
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

/** SMS yalnızca kritik sipariş olaylarında (proje sahibinin kararı, 09.12.2026). */
const SMS_TYPES = new Set<NotificationType>([
  'offerReceived',
  'offerCountered',
  'offerAccepted',
  'offerRejected',
  'orderPaid',
  'depositPaid',
  'orderCodPlaced',
  'shipDeadlineSoon',
  'orderDelivered',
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
  favoriteOffer: 'favoriteOffer',
  priceDrop: 'priceDrops',
  savedSearch: 'savedSearches',
  storeNewListings: 'storeFollows',
  garageReminder: 'garageReminder',
  viewingBooked: 'viewingBooked',
  viewingCancelled: 'viewingCancelled',
  viewingReminder: 'viewingReminder',
  orderPaid: 'orderPaid',
  digitalSold: 'digitalSold',
  digitalCodesReady: 'digitalCodesReady',
  orderCodPlaced: 'orderCodPlaced',
  orderShipped: 'orderShipped',
  orderDelivered: 'orderDelivered',
  orderCompleted: 'orderCompleted',
  orderCancelled: 'orderCancelled',
  orderIssueReported: 'orderIssueReported',
  disputeAccepted: 'disputeAccepted',
  disputeEscalated: 'disputeEscalated',
  disputeRefunded: 'disputeRefunded',
  disputeReturnSoon: 'disputeReturnSoon',
  disputeReturnDelivered: 'disputeReturnDelivered',
  disputeReturnExpired: 'disputeReturnExpired',
  disputeDecided: 'disputeDecided',
  disputeAppealed: 'disputeAppealed',
  disputeSettled: 'disputeSettled',
  disputeRejected: 'disputeRejected',
  riskHeld: 'riskHeld',
  riskCleared: 'riskCleared',
  riskRejected: 'riskRejected',
  shipDeadlineSoon: 'shipDeadlineSoon',
  approveDeadlineSoon: 'approveDeadlineSoon',
  depositPaid: 'depositPaid',
  depositAppointment: 'depositAppointment',
  depositAppointmentSoon: 'depositAppointmentSoon',
  depositDue: 'depositDue',
  depositForfeited: 'depositForfeited',
  withdrawalPaid: 'withdrawalPaid',
  withdrawalRejected: 'withdrawalRejected',
  invoiceIssued: 'invoiceIssued',
  storeExpiring: 'storeExpiring',
  storeRenewed: 'storeRenewed',
  storeRenewalFailed: 'storeRenewalFailed',
  storeExpired: 'storeExpired',
  penaltyApplied: 'penaltyApplied',
  appealDecided: 'appealDecided',
  reviewHidden: 'reviewHidden',
  questionReceived: 'questionReceived',
  questionAnswered: 'questionAnswered',
  questionHidden: 'questionHidden',
  questionAnswerRemoved: 'questionAnswerRemoved',
  buyRequestOffer: 'buyRequestOffer',
  buyRequestHidden: 'buyRequestHidden',
  listingVideoRejected: 'listingVideoRejected',
  businessReviewed: 'businessReviewed',
  inviteReward: 'inviteReward',
  supportReplied: 'supportReplied',
  supportClosed: 'supportClosed',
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
