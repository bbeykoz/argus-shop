import { describe, expect, it } from 'vitest';
import { QUICK_QUESTIONS, QUICK_REPLIES_OF, quickQuestions } from './quick-questions.config.js';

describe('hazır sorular', () => {
  it('kategorinin köküne göre değişir', () => {
    expect(quickQuestions('vehicles.cars')).toContain('damage');
    expect(quickQuestions('vehicles.cars')).not.toContain('shipping');
    expect(quickQuestions('realEstate.housing.rent')).toContain('dues');
    expect(quickQuestions('fashion.women.dresses')).toContain('fit');
    expect(quickQuestions('digital.epin')).not.toContain('visit');
  });

  it('bilinmeyen kategoride genel sorular', () => {
    expect(quickQuestions(null)).toEqual(quickQuestions('secondHand.home'));
    expect(quickQuestions('constructor')).toEqual(quickQuestions(null));
  });

  it('her sorunun yanıtı var; yanıt tek soruya ait', () => {
    const replies = QUICK_QUESTIONS.flatMap((question) => [...QUICK_REPLIES_OF[question]]);
    expect(QUICK_QUESTIONS.every((question) => QUICK_REPLIES_OF[question].length > 0)).toBe(true);
    expect(new Set(replies).size).toBe(replies.length);
  });
});
