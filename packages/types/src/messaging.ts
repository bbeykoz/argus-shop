/**
 * Mesajlaşma kuralları (ADR-0024, ADR-0027, ADR-0085). API sınırları ve web ile mobilin sohbet
 * listesi mantığı buradan okunur.
 */

/** Bir iletinin en uzun metni (karakter). */
export const MESSAGE_MAX = 2000;
/** Sohbet şikâyeti notunun en uzun hâli. */
export const MESSAGE_REPORT_NOTE_MAX = 1000;

export const MESSAGE_REPORT_REASONS = [
  'FRAUD',
  'SPAM',
  'HARASSMENT',
  'OFF_PLATFORM_PAYMENT',
  'OTHER',
] as const;
export type MessageReportReason = (typeof MESSAGE_REPORT_REASONS)[number];

export type Side = 'SELLER' | 'BUYER';
export type OfferStatus =
  'PENDING' | 'ACCEPTED' | 'REJECTED' | 'COUNTERED' | 'WITHDRAWN' | 'EXPIRED';

/** Karşı tarafın "yazıyor" bilgisi bu kadar gösterilir. */
export const TYPING_SHOWN_MS = 4_000;
/** "Yazıyorum" olayı en çok bu aralıkla gönderilir. */
export const TYPING_EMIT_MS = 2_000;

/** Hazır cevaplar (çeviri anahtarı `messages.quick.*`), tarafa göre. */
export const QUICK_REPLIES: Readonly<Record<Side, readonly string[]>> = {
  BUYER: ['available', 'lastPrice', 'shipping', 'safePay'],
  SELLER: ['stillAvailable', 'useSafePay', 'shippingYes', 'thanks'],
};

/** Karşı tarafın görünen adı; hesap silinmiş veya profil yoksa `null`. */
export function counterpartName(counterpart: {
  readonly available: boolean;
  readonly displayName: string | null;
}): string | null {
  return counterpart.available && counterpart.displayName ? counterpart.displayName : null;
}

interface Ordered {
  readonly id: string;
  readonly createdAt: string;
}

/**
 * İletileri tek listede birleştirir: kimliğe göre tekil, eskiden yeniye. Gerçek zamanlı kanal
 * ve REST yanıtı aynı iletiyi iki kez getirebilir; son gelen (güncel teklif durumu) kalır.
 */
export function mergeMessages<M extends Ordered>(
  current: readonly M[],
  incoming: readonly M[],
): M[] {
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || (a.id < b.id ? -1 : 1),
  );
}

/**
 * Teklif iletileri aynı teklifi taşır; yanıt (sistem iletisi) gelince eski kart da güncel
 * durumu göstersin diye teklif durumu bütün listeye yayılır.
 */
export function withLatestOffers<
  O extends { readonly id: string },
  M extends { readonly offer: O | null },
>(messages: readonly M[]): M[] {
  const latest = new Map<string, O>();
  for (const m of messages) if (m.offer) latest.set(m.offer.id, m.offer);
  return messages.map((m) => (m.offer ? { ...m, offer: latest.get(m.offer.id)! } : m));
}

/** Benim karşı tarafça okunan son iletim ("Görüldü"). */
export function lastReadMine(
  messages: readonly (Ordered & { readonly fromMe: boolean })[],
  readByThemAt: string | null,
): string | null {
  if (!readByThemAt) return null;
  const mine = messages.filter((m) => m.fromMe && m.createdAt <= readByThemAt);
  return mine.at(-1)?.id ?? null;
}
