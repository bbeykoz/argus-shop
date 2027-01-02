import { createTranslator, type MessageKey, type TranslateValues } from '@argus/i18n';
import type { Locale } from '@argus/types';

export type EmailTemplate =
  | 'verify'
  | 'accountExists'
  | 'passwordReset'
  | 'passwordChanged'
  | 'newSignIn'
  | 'socialLinked'
  | 'dataExportReady'
  | 'accountDeletionScheduled'
  | 'accountDeletionCancelled'
  | 'accountDeleted'
  | 'priceDrops'
  | 'savedSearches'
  | 'storeFollows'
  | 'messageNew'
  | 'offerReceived'
  | 'offerCountered'
  | 'offerAccepted'
  | 'offerRejected'
  | 'orderPaid'
  | 'digitalSold'
  | 'digitalCodesReady'
  | 'orderCodPlaced'
  | 'orderShipped'
  | 'orderDelivered'
  | 'orderCompleted'
  | 'orderCancelled'
  | 'orderIssueReported'
  | 'disputeAccepted'
  | 'disputeEscalated'
  | 'disputeRefunded'
  | 'disputeReturnSoon'
  | 'disputeReturnDelivered'
  | 'disputeReturnExpired'
  | 'disputeDecided'
  | 'disputeAppealed'
  | 'disputeSettled'
  | 'disputeRejected'
  | 'riskHeld'
  | 'riskCleared'
  | 'riskRejected'
  | 'shipDeadlineSoon'
  | 'approveDeadlineSoon'
  | 'depositPaid'
  | 'depositAppointment'
  | 'depositAppointmentSoon'
  | 'depositDue'
  | 'depositForfeited'
  | 'withdrawalPaid'
  | 'withdrawalRejected'
  | 'invoiceIssued'
  | 'storeExpiring'
  | 'storeRenewed'
  | 'storeRenewalFailed'
  | 'storeExpired'
  | 'penaltyApplied'
  | 'appealDecided'
  | 'reviewHidden'
  | 'favoriteOffer'
  | 'questionReceived'
  | 'questionAnswered'
  | 'questionHidden'
  | 'questionAnswerRemoved'
  | 'buyRequestOffer'
  | 'garageReminder'
  | 'viewingBooked'
  | 'viewingCancelled'
  | 'viewingReminder'
  | 'buyRequestHidden'
  | 'listingVideoRejected'
  | 'businessReviewed'
  | 'inviteReward'
  | 'supportReplied'
  | 'supportClosed'
  | 'dsaNoticeConfirm'
  | 'dsaNoticeReceived'
  | 'dsaNoticeDecided';

/**
 * Şablonun hangi bölümleri var: uyarı paragrafı, "siz yapmadıysanız yok sayın" kapanışı ve
 * bildirimin nasıl kapatılacağını anlatan not.
 */
interface Parts {
  readonly warning: boolean;
  readonly ignore: boolean;
  readonly note?: boolean;
  /**
   * Alıcının hesabı olmayabilir (girişsiz DSA bildirimi): alt bilgi "hesabınızla ilgili" yerine
   * bildirime atıf yapar (Faz 7h).
   */
  readonly noAccount?: boolean;
}
const PARTS: Record<EmailTemplate, Parts> = {
  verify: { warning: false, ignore: true },
  accountExists: { warning: false, ignore: true },
  passwordReset: { warning: false, ignore: true },
  passwordChanged: { warning: true, ignore: false },
  newSignIn: { warning: true, ignore: false },
  socialLinked: { warning: true, ignore: false },
  dataExportReady: { warning: false, ignore: false },
  accountDeletionScheduled: { warning: true, ignore: false },
  accountDeletionCancelled: { warning: false, ignore: false },
  accountDeleted: { warning: false, ignore: false },
  priceDrops: { warning: false, ignore: false, note: true },
  savedSearches: { warning: false, ignore: false, note: true },
  storeFollows: { warning: false, ignore: false, note: true },
  messageNew: { warning: false, ignore: false, note: true },
  offerReceived: { warning: false, ignore: false, note: true },
  offerCountered: { warning: false, ignore: false, note: true },
  offerAccepted: { warning: false, ignore: false, note: true },
  offerRejected: { warning: false, ignore: false, note: true },
  orderPaid: { warning: false, ignore: false, note: true },
  digitalSold: { warning: false, ignore: false, note: true },
  digitalCodesReady: { warning: false, ignore: false, note: true },
  orderCodPlaced: { warning: false, ignore: false, note: true },
  orderShipped: { warning: false, ignore: false, note: true },
  orderDelivered: { warning: false, ignore: false, note: true },
  orderCompleted: { warning: false, ignore: false, note: true },
  orderCancelled: { warning: false, ignore: false, note: true },
  orderIssueReported: { warning: false, ignore: false, note: true },
  disputeAccepted: { warning: false, ignore: false, note: true },
  disputeEscalated: { warning: false, ignore: false, note: true },
  disputeRefunded: { warning: false, ignore: false, note: true },
  disputeReturnSoon: { warning: false, ignore: false, note: true },
  disputeReturnDelivered: { warning: false, ignore: false, note: true },
  disputeReturnExpired: { warning: false, ignore: false, note: true },
  disputeDecided: { warning: false, ignore: false, note: true },
  disputeAppealed: { warning: false, ignore: false, note: true },
  disputeSettled: { warning: false, ignore: false, note: true },
  disputeRejected: { warning: false, ignore: false, note: true },
  riskHeld: { warning: false, ignore: false, note: true },
  riskCleared: { warning: false, ignore: false, note: true },
  riskRejected: { warning: false, ignore: false, note: true },
  shipDeadlineSoon: { warning: false, ignore: false, note: true },
  approveDeadlineSoon: { warning: false, ignore: false, note: true },
  depositPaid: { warning: false, ignore: false, note: true },
  depositAppointment: { warning: false, ignore: false, note: true },
  depositAppointmentSoon: { warning: false, ignore: false, note: true },
  depositDue: { warning: false, ignore: false, note: true },
  depositForfeited: { warning: false, ignore: false, note: true },
  withdrawalPaid: { warning: false, ignore: false, note: true },
  withdrawalRejected: { warning: false, ignore: false, note: true },
  invoiceIssued: { warning: false, ignore: false, note: true },
  storeExpiring: { warning: false, ignore: false, note: true },
  storeRenewed: { warning: false, ignore: false, note: true },
  storeRenewalFailed: { warning: false, ignore: false, note: true },
  storeExpired: { warning: false, ignore: false, note: true },
  penaltyApplied: { warning: false, ignore: false, note: true },
  appealDecided: { warning: false, ignore: false },
  reviewHidden: { warning: false, ignore: false, note: true },
  favoriteOffer: { warning: false, ignore: false, note: true },
  questionReceived: { warning: false, ignore: false, note: true },
  questionAnswered: { warning: false, ignore: false, note: true },
  questionHidden: { warning: false, ignore: false, note: true },
  questionAnswerRemoved: { warning: false, ignore: false, note: true },
  buyRequestOffer: { warning: false, ignore: false, note: true },
  garageReminder: { warning: false, ignore: false, note: true },
  viewingBooked: { warning: false, ignore: false, note: true },
  viewingCancelled: { warning: false, ignore: false, note: true },
  viewingReminder: { warning: false, ignore: false, note: true },
  buyRequestHidden: { warning: false, ignore: false, note: true },
  listingVideoRejected: { warning: false, ignore: false, note: true },
  businessReviewed: { warning: false, ignore: false },
  inviteReward: { warning: false, ignore: false },
  supportReplied: { warning: false, ignore: false, note: true },
  supportClosed: { warning: false, ignore: false, note: true },
  // DSA bildirimi (Faz 7e): bildiren hesap sahibi olmayabilir; kapanış ve not yok.
  dsaNoticeConfirm: { warning: false, ignore: true, noAccount: true },
  dsaNoticeReceived: { warning: false, ignore: false, noAccount: true },
  dsaNoticeDecided: { warning: false, ignore: false, noAccount: true },
};

export interface RenderedEmail {
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

export interface EmailInput {
  readonly name: string;
  readonly actionUrl?: string;
  readonly values?: TranslateValues;
  /** Bağlantılı madde listesi (ör. fiyatı düşen favoriler); metin hazır biçimlenmiş gelir. */
  readonly items?: readonly { readonly text: string; readonly url: string }[];
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);
}

/**
 * Basit, erişilebilir e-posta şablonu. Metinler çeviri dosyalarından (`email.*`) gelir; Faz 2'de
 * veritabanındaki çeviri tablosuna taşınacak (CLAUDE.md 6.2).
 */
export function renderEmail(
  locale: Locale,
  template: EmailTemplate,
  input: EmailInput,
): RenderedEmail {
  const t = createTranslator(locale);
  const key = (part: string) => `email.${template}.${part}` as MessageKey;
  const values = input.values ?? {};
  const subject = t(key('subject'), values);
  const greeting = t('email.greeting', { name: input.name });
  const body = t(key('body'), values);
  const warning = PARTS[template].warning ? t(key('warning')) : undefined;
  const action = input.actionUrl ? t(key('action')) : undefined;
  const closing = PARTS[template].ignore ? t('email.ignore') : undefined;
  const note = PARTS[template].note ? t(key('note')) : undefined;
  const items = input.items ?? [];
  const footer = t(PARTS[template].noAccount ? 'email.footerNotice' : 'email.footer');

  const textParts = [greeting, body];
  if (items.length > 0) textParts.push(items.map((i) => `- ${i.text}\n  ${i.url}`).join('\n'));
  if (action && input.actionUrl) textParts.push(`${action}: ${input.actionUrl}`);
  if (warning) textParts.push(warning);
  if (closing) textParts.push(closing);
  if (note) textParts.push(note);
  textParts.push('—', footer);

  const p = (text: string) => `<p style="margin:0 0 16px">${escapeHtml(text)}</p>`;
  const html = [
    `<!doctype html><html lang="${locale}"><body style="font-family:Inter,'Noto Sans',Arial,sans-serif;color:#111;line-height:1.5;max-width:560px;margin:0 auto;padding:24px">`,
    p(greeting),
    p(body),
    items.length > 0
      ? `<ul style="margin:0 0 16px;padding-left:20px">${items
          .map(
            (i) =>
              `<li style="margin:0 0 8px"><a href="${escapeHtml(i.url)}" style="color:#111">${escapeHtml(i.text)}</a></li>`,
          )
          .join('')}</ul>`
      : '',
    action && input.actionUrl
      ? `<p style="margin:24px 0"><a href="${escapeHtml(input.actionUrl)}" style="background:#111;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;display:inline-block">${escapeHtml(action)}</a></p>` +
        `<p style="margin:0 0 16px;font-size:13px;color:#555">${escapeHtml(t('email.linkFallback'))}<br>${escapeHtml(input.actionUrl)}</p>`
      : '',
    warning ? `<p style="margin:0 0 16px;font-weight:600">${escapeHtml(warning)}</p>` : '',
    closing ? p(closing) : '',
    note ? `<p style="margin:0 0 16px;font-size:13px;color:#555">${escapeHtml(note)}</p>` : '',
    `<hr style="border:none;border-top:1px solid #ddd;margin:24px 0"><p style="font-size:12px;color:#777">${escapeHtml(footer)}</p>`,
    '</body></html>',
  ].join('');

  return { subject, text: textParts.join('\n\n'), html };
}
