/**
 * Sık sorulan soruların başlıkları ve sitenin hazır soruları (ADR-0127, ADR-0153). Hazır soruların
 * metni `info.faq.items` altında; panelden değiştirilebilir, gizlenebilir, yenisi eklenebilir.
 */
export const FAQ_GROUPS = [
  {
    id: 'buying',
    items: ['safePay', 'approve', 'notShipped', 'problem', 'withdrawal', 'cod'],
  },
  { id: 'selling', items: ['listingFee', 'commission', 'payout', 'store'] },
  { id: 'digital', items: ['instant', 'account'] },
  { id: 'safety', items: ['offPlatform', 'fakeSite', 'report'] },
  { id: 'account', items: ['phone', 'delete'] },
] as const;

export type FaqTopic = (typeof FAQ_GROUPS)[number]['id'];
export type FaqKey = (typeof FAQ_GROUPS)[number]['items'][number];
export const FAQ_TOPICS = ['buying', 'selling', 'digital', 'safety', 'account'] as const;

/** Metne `{ad}` diye yazılan, market ayarından gelen değerler. */
export const FAQ_VALUES = [
  'approveHours',
  'shipDays',
  'commission',
  'minPayout',
  'deleteDays',
] as const;
export type FaqValue = (typeof FAQ_VALUES)[number];

/** Panelden eklenebilecek en çok soru (market başına). */
export const FAQ_CUSTOM_MAX = 60;

const isFaqValue = (name: string): name is FaqValue =>
  (FAQ_VALUES as readonly string[]).includes(name);

/** Tanınmayan `{ad}` ya da eşi olmayan süslü ayraç; metin düzgünse null. */
export function unknownFaqValue(text: string): string | null {
  for (const match of text.matchAll(/\{([^{}]*)\}/g)) {
    if (!isFaqValue(match[1]!)) return match[0];
  }
  return /[{}]/.exec(text.replace(/\{[^{}]*\}/g, ''))?.[0] ?? null;
}

/** `{ad}` yerine değeri koyar; tanınmayan ad olduğu gibi kalır. */
export function fillFaq(text: string, values: Readonly<Record<FaqValue, string>>): string {
  return text.replace(/\{([^{}]*)\}/g, (token, name: string) =>
    isFaqValue(name) ? values[name] : token,
  );
}
