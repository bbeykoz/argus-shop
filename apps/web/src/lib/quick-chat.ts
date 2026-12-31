import {
  QUICK_QUESTIONS,
  QUICK_REPLIES_OF,
  quickQuestions,
  type QuickQuestion,
  type QuickReply,
} from '@argus/config';
import type { ListingView } from './listing-api';

/** İlanın sohbette gereken bilgisi: soruların yanıtı bunlardan okunur. */
export interface ChatFacts {
  readonly categoryKey: string | null;
  readonly damage: boolean | null;
  /** İlanda yazan aidat (birimiyle birlikte gösterilir). */
  readonly dues: { readonly amount: number; readonly unit: string | null } | null;
  readonly swap: boolean;
  readonly negotiable: boolean;
  readonly shipping: boolean;
  readonly safePayment: boolean;
}

export function chatFacts(
  listing: Pick<
    ListingView,
    'category' | 'attributes' | 'swap' | 'negotiable' | 'delivery' | 'safePayment'
  >,
): ChatFacts {
  const attribute = (key: string) => listing.attributes.find((a) => a.key === key);
  const damage = attribute('damageRecord')?.value;
  const dues = attribute('dues');
  return {
    categoryKey: listing.category.path.at(-1)?.key ?? null,
    damage: typeof damage === 'boolean' ? damage : null,
    dues: typeof dues?.value === 'number' ? { amount: dues.value, unit: dues.unit } : null,
    swap: listing.swap,
    negotiable: listing.negotiable,
    shipping: listing.delivery.includes('SHIPPING'),
    safePayment: listing.safePayment,
  };
}

/** İlanda yazan yanıt (`web.messages.known.*`); ilan söylemiyorsa null: satıcıya sorulur. */
export type KnownAnswer =
  'damageNone' | 'damageSome' | 'dues' | 'swap' | 'negotiable' | 'shipping' | 'safePay';

export function knownAnswer(question: QuickQuestion, facts: ChatFacts | null): KnownAnswer | null {
  if (!facts) return null;
  switch (question) {
    case 'damage':
      return facts.damage === null ? null : facts.damage ? 'damageSome' : 'damageNone';
    case 'dues':
      return facts.dues ? 'dues' : null;
    // "Olur" işaretlenmemişse satıcı düşünmemiş olabilir: yanıt verilmez, sorulur.
    case 'swap':
      return facts.swap ? 'swap' : null;
    case 'lastPrice':
      return facts.negotiable ? 'negotiable' : null;
    case 'shipping':
      return facts.shipping ? 'shipping' : null;
    case 'safePay':
      return facts.safePayment ? 'safePay' : null;
    default:
      return null;
  }
}

/** Alıcının soruları; Güvenli Öde kapalı ilanda o soru yok. */
export const buyerQuestions = (facts: ChatFacts | null): readonly QuickQuestion[] =>
  quickQuestions(facts?.categoryKey ?? null).filter(
    (question) => question !== 'safePay' || !facts || facts.safePayment,
  );

/** İlanda yazan bilgiye uyan yanıt: satıcı ilanıyla çelişen hazır yanıt görmez. */
const REPLY_OF: Partial<Record<KnownAnswer, QuickReply>> = {
  damageNone: 'damageNone',
  damageSome: 'damageSome',
  dues: 'duesListed',
  swap: 'swapYes',
  shipping: 'shippingYes',
  negotiable: 'priceTalk',
};

/** Satıcının yanıtları: son soru hazır sorulardansa ona, değilse genel. */
export function sellerReplies(
  question: QuickQuestion | null,
  facts: ChatFacts | null,
): readonly QuickReply[] {
  if (question) {
    const known = knownAnswer(question, facts);
    const reply = known ? REPLY_OF[known] : undefined;
    if (reply) return [reply, 'thanks'];
    // Aidat ilanda yazmıyorsa hazır yanıtı da yok: satıcı tutarı kendisi yazar.
    if (question !== 'dues') return [...QUICK_REPLIES_OF[question], 'thanks'];
  }
  return [
    'stillAvailable',
    ...(!facts || facts.safePayment ? (['useSafePay'] as const) : []),
    ...(!facts || facts.shipping ? (['shippingYes'] as const) : []),
    'thanks',
  ];
}

const QUICK_KEYS: readonly string[] = [
  ...QUICK_QUESTIONS,
  ...QUICK_QUESTIONS.flatMap((question) => [...QUICK_REPLIES_OF[question]]),
  'thanks',
];

/**
 * Hazır metinlerin bütün dillerdeki yazılışı → anahtarı. Türkçe hazır soru, Bulgarca kullanan
 * satıcıya kendi dilinde de gösterilir: bizim metnimizdir, makine çevirisi değildir.
 */
export function quickTexts(
  texts: readonly Readonly<Record<string, string>>[],
): Readonly<Record<string, string>> {
  return Object.fromEntries(
    texts.flatMap((quick) =>
      QUICK_KEYS.flatMap((key) => (quick[key] === undefined ? [] : [[quick[key], key]])),
    ),
  );
}

/** Karşı tarafın son iletisi hazır soruysa o soru; araya yanıt girdiyse yok. */
export function openQuestion(
  messages: readonly { readonly fromMe: boolean; readonly body: string | null }[],
  known: Readonly<Record<string, string>>,
): QuickQuestion | null {
  const last = messages.at(-1);
  if (!last || last.fromMe || !last.body) return null;
  const key = Object.hasOwn(known, last.body) ? known[last.body] : undefined;
  return QUICK_QUESTIONS.find((question) => question === key) ?? null;
}
