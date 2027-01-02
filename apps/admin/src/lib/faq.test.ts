import { describe, expect, it } from 'vitest';
import { faqBody, faqFieldName, faqQuestion, movedRefs, type FaqAdminItem } from './faq';

const text = (question: string) => ({ question, answer: 'Yanıt' });
const item: FaqAdminItem = {
  ref: 'commission',
  builtIn: true,
  topic: 'selling',
  hidden: false,
  offered: true,
  texts: { tr: text('Benim sorum') },
  site: { tr: text('Hazır'), bg: text('Готов'), en: text('Ready') },
};

describe('sık sorulan sorular (ADR-0153)', () => {
  it('liste panelin dilinde yazar: önce kendi metni, sonra hazır metin, sonra varsayılan dil', () => {
    expect(faqQuestion(item, 'tr', 'tr')).toBe('Benim sorum');
    expect(faqQuestion(item, 'en', 'tr')).toBe('Ready');
    expect(faqQuestion({ ...item, site: null }, 'en', 'tr')).toBe('Benim sorum');
  });

  it('yalnızca işaretli dillerin metni gönderilir; hata aynı dilin alanına döner', () => {
    const form = new FormData();
    for (const [name, value] of Object.entries({
      topic: 'selling',
      hidden: 'on',
      'question.tr': 'Kapalı dil',
      'own.en': 'on',
      'question.en': ' Do you invoice? ',
      'answer.en': 'Yes, always.',
    })) {
      form.set(name, value);
    }
    const body = faqBody(form, ['tr', 'bg', 'en']);
    expect(body).toEqual({
      topic: 'selling',
      hidden: true,
      texts: [{ locale: 'en', question: 'Do you invoice?', answer: 'Yes, always.' }],
    });
    expect(faqFieldName('texts.0.answer', body)).toBe('answer.en');
    expect(faqFieldName('topic', body)).toBe('topic');
  });

  it('kenardaki soru taşınmaz', () => {
    expect(movedRefs(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(movedRefs(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b']);
    expect(movedRefs(['a', 'b'], 0, -1)).toBeNull();
    expect(movedRefs(['a', 'b'], 1, 1)).toBeNull();
  });
});
