/**
 * Sohbetteki hazır sorular ve yanıtlar (ADR-0142). Kategorinin köküne göre değişir: araçta hasar
 * kaydı, evde aidat, giyimde beden sorulur. Metinler `web.messages.quick.*` çevirilerindedir.
 */
export const QUICK_REPLIES_OF = {
  available: ['stillAvailable', 'sold'],
  lastPrice: ['priceTalk', 'priceFixed'],
  shipping: ['shippingYes', 'handOver'],
  safePay: ['useSafePay'],
  damage: ['damageNone', 'damageSome'],
  swap: ['swapYes', 'swapNo'],
  loan: ['loanYes', 'loanNo'],
  expertise: ['expertiseYes'],
  visit: ['visitWeekday', 'visitWeekend'],
  dues: ['duesListed'],
  furnished: ['furnishedYes', 'furnishedNo'],
  defect: ['defectNone', 'defectSome'],
  fit: ['fitTrue', 'fitSmall'],
  deliveryTime: ['deliveryNow', 'deliveryToday'],
  start: ['startNow', 'startSoon'],
  vaccines: ['vaccinesYes', 'vaccinesNo'],
} as const satisfies Readonly<Record<string, readonly string[]>>;

export type QuickQuestion = keyof typeof QUICK_REPLIES_OF;
export type QuickReply = (typeof QUICK_REPLIES_OF)[QuickQuestion][number] | 'thanks';

export const QUICK_QUESTIONS = Object.keys(QUICK_REPLIES_OF) as readonly QuickQuestion[];

const GOODS: readonly QuickQuestion[] = [
  'available',
  'lastPrice',
  'shipping',
  'defect',
  'swap',
  'safePay',
];
const WORK: readonly QuickQuestion[] = ['available', 'lastPrice', 'start'];

/** Kök kategori → alıcının soruları, gösterim sırasıyla. */
const QUESTIONS_OF: Readonly<Record<string, readonly QuickQuestion[]>> = {
  vehicles: ['available', 'lastPrice', 'damage', 'swap', 'expertise', 'loan', 'visit'],
  realEstate: ['available', 'lastPrice', 'dues', 'loan', 'furnished', 'swap', 'visit'],
  fashion: ['available', 'lastPrice', 'fit', 'defect', 'shipping', 'safePay'],
  digital: ['available', 'deliveryTime', 'lastPrice', 'safePay'],
  services: WORK,
  lessons: WORK,
  jobs: ['available', 'start'],
  animals: ['available', 'vaccines', 'visit'],
};

/** Alıcının soracakları; kategorisi bilinmeyen (kaldırılmış) ilanda genel sorular. */
export function quickQuestions(categoryKey: string | null): readonly QuickQuestion[] {
  const root = categoryKey?.split('.')[0] ?? '';
  return Object.hasOwn(QUESTIONS_OF, root) ? QUESTIONS_OF[root]! : GOODS;
}
