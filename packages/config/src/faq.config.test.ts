import { describe, expect, it } from 'vitest';
import { FAQ_GROUPS, FAQ_TOPICS, fillFaq, unknownFaqValue } from './faq.config.js';

const values = {
  approveHours: '48',
  shipDays: '3',
  commission: '%5',
  minPayout: '50 ₺',
  deleteDays: '30',
};

describe('sık sorulan soruların canlı değerleri (ADR-0153)', () => {
  it('başlık listesi hazır soruların başlıklarıyla aynıdır; anahtarlar tekildir', () => {
    expect(FAQ_GROUPS.map((group) => group.id)).toEqual([...FAQ_TOPICS]);
    const keys = FAQ_GROUPS.flatMap((group) => [...group.items]);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('yalnızca tanınan değerler yazılabilir', () => {
    expect(unknownFaqValue('Kesinti {commission}, süre {approveHours} saat.')).toBeNull();
    expect(unknownFaqValue('Kesinti {komisyon}')).toBe('{komisyon}');
    expect(unknownFaqValue('Kesinti {commission')).toBe('{');
    expect(unknownFaqValue('{}')).toBe('{}');
  });

  it('değerler metne yerleşir', () => {
    expect(fillFaq('{commission} kesinti, yine {commission}; {baska}', values)).toBe(
      '%5 kesinti, yine %5; {baska}',
    );
  });
});
