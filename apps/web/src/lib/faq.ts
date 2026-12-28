import { foldText } from './suggest';

/** Sık sorulan sorular sayfasının grupları ve soruları; metinler `info.faq.items` altında. */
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
export type FaqId = (typeof FAQ_GROUPS)[number]['items'][number];

export interface FaqItem {
  readonly id: string;
  readonly question: string;
  readonly answer: string;
}

export interface FaqGroup {
  readonly id: string;
  readonly title: string;
  readonly items: readonly FaqItem[];
}

/** Aranan her sözcük soruda ya da yanıtta geçmeli; büyük harf ve aksan farkı önemsenmez. */
export function filterFaq(groups: readonly FaqGroup[], query: string): FaqGroup[] {
  const words = foldText(query).split(/\s+/).filter(Boolean);
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        const text = foldText(`${item.question} ${item.answer}`);
        return words.every((word) => text.includes(word));
      }),
    }))
    .filter((group) => group.items.length > 0);
}

export function faqJsonLd(groups: readonly FaqGroup[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: groups.flatMap((group) =>
      group.items.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: { '@type': 'Answer', text: item.answer },
      })),
    ),
  };
}
