import type { Counterpart, MessageView, OfferView, Side } from './api/messaging-types';

/** Bir iletinin en uzun metni (API ile aynı). */
export const MESSAGE_MAX = 2000;
/** Karşı tarafın "yazıyor" bilgisi bu kadar gösterilir. */
export const TYPING_SHOWN_MS = 4_000;
/** "Yazıyorum" olayı en çok bu aralıkla gönderilir. */
export const TYPING_EMIT_MS = 2_000;

/** Hazır cevaplar (`messages.quick.*`), tarafa göre (web ile aynı). */
export const QUICK_REPLIES: Readonly<Record<Side, readonly string[]>> = {
  BUYER: ['available', 'lastPrice', 'shipping', 'safePay'],
  SELLER: ['stillAvailable', 'useSafePay', 'shippingYes', 'thanks'],
};

export const REPORT_REASONS = [
  'FRAUD',
  'SPAM',
  'HARASSMENT',
  'OFF_PLATFORM_PAYMENT',
  'OTHER',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** Karşı tarafın görünen adı; hesap silinmiş veya profil yoksa `null`. */
export function counterpartName(counterpart: Counterpart): string | null {
  return counterpart.available && counterpart.displayName ? counterpart.displayName : null;
}

/**
 * İletileri tek listede birleştirir: kimliğe göre tekil, eskiden yeniye. Gerçek zamanlı kanal
 * ve REST yanıtı aynı iletiyi iki kez getirebilir; son gelen (güncel teklif durumu) kalır.
 */
export function mergeMessages(
  current: readonly MessageView[],
  incoming: readonly MessageView[],
): MessageView[] {
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || (a.id < b.id ? -1 : 1),
  );
}

/** Teklif durumu bütün listeye yayılır: yanıt gelince eski kart da güncel durumu gösterir. */
export function withLatestOffers(messages: readonly MessageView[]): MessageView[] {
  const latest = new Map<string, OfferView>();
  for (const m of messages) if (m.offer) latest.set(m.offer.id, m.offer);
  return messages.map((m) => (m.offer ? { ...m, offer: latest.get(m.offer.id)! } : m));
}

/** Benim karşı tarafça okunan son iletim ("Görüldü"). */
export function lastReadMine(
  messages: readonly MessageView[],
  readByThemAt: string | null,
): string | null {
  if (!readByThemAt) return null;
  const mine = messages.filter((m) => m.fromMe && m.createdAt <= readByThemAt);
  return mine.at(-1)?.id ?? null;
}

/** Cihazın saat dilimi (tarih ve saat gösterimi). */
export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}
