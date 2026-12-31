import { getMessages } from '@argus/i18n';
import { LOCALES } from '@argus/types';
import { describe, expect, it } from 'vitest';
import { FAQ_GROUPS, faqJsonLd, filterFaq, type FaqGroup } from './faq';

const groups: FaqGroup[] = [
  {
    id: 'buying',
    title: 'Satın alma',
    items: [
      { id: 'a', question: 'Ürün elime ulaştı', answer: 'Kontrol et ve onayla.' },
      { id: 'b', question: 'İade var mı?', answer: 'Kurumsal satıcıda 14 gün.' },
    ],
  },
  { id: 'selling', title: 'Satış', items: [{ id: 'c', question: 'Komisyon', answer: 'Yüzde 5' }] },
];

describe('sık sorulan sorular', () => {
  it('her sorunun üç dilde metni var, fazlası yok', () => {
    const ids = FAQ_GROUPS.flatMap((group) => [...group.items]).sort();
    for (const locale of LOCALES) {
      const items = getMessages(locale).info.faq.items;
      expect(Object.keys(items).sort(), locale).toEqual(ids);
    }
  });

  it('boş arama her şeyi gösterir; arama harf ve aksan farkına bakmaz, boş grubu düşürür', () => {
    expect(filterFaq(groups, '  ')).toEqual(groups);
    expect(filterFaq(groups, 'IADE').map((g) => g.items.map((i) => i.id))).toEqual([['b']]);
    expect(filterFaq(groups, 'urun onayla').map((g) => g.items.map((i) => i.id))).toEqual([['a']]);
    expect(filterFaq(groups, 'urun komisyon')).toEqual([]);
  });

  it('arama motoru için FAQPage verisi bütün soruları taşır', () => {
    const data = faqJsonLd(groups);
    expect(data['@type']).toBe('FAQPage');
    expect(data.mainEntity.map((entry) => entry.name)).toEqual([
      'Ürün elime ulaştı',
      'İade var mı?',
      'Komisyon',
    ]);
    expect(data.mainEntity[2]!.acceptedAnswer.text).toBe('Yüzde 5');
  });
});
