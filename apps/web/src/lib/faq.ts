import type { FaqTopic } from '@argus/config';
import { foldText } from './suggest';

export interface FaqItem {
  readonly id: string;
  readonly question: string;
  readonly answer: string;
}

/** `GET /v1/faq` başlığı; adı çeviri dosyasından (`info.faq.groups`). */
export interface FaqTopicItems {
  readonly id: FaqTopic;
  readonly items: readonly FaqItem[];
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
