import { describe, expect, it } from 'vitest';
import { foldWords } from './normalize.js';
import {
  blocking,
  compileRules,
  foldRule,
  matchTerms,
  scanFields,
  type RuleRow,
} from './scanner.js';

const fold = (text: string, locale: 'tr' | 'bg' | 'en' = 'tr') => foldWords(text, locale).join(' ');

describe('foldWords', () => {
  it('Türkçe harfler ve I/İ kuralı', () => {
    expect(fold('SİLAH ŞIRINGA Çiğ')).toBe('silah siringa cig');
    expect(fold('ILIK', 'tr')).toBe('ilik');
    expect(fold('İstanbul', 'en')).toBe('istanbul');
  });

  it('rakam ve sembol taklitleri yalnızca harf içeren kelimede', () => {
    expect(fold('s1l@h 5at1l1k')).toBe('silah satilik');
    expect(fold('fiyat 1500 $')).toBe('fiyat 1500');
  });

  it('tek harf dizileri birleşir, tekrarlar teke iner, görünmez karakterler silinir', () => {
    expect(fold('s.i.l.a.h satılık')).toBe('silah satilik');
    expect(fold('s i l a h')).toBe('silah');
    expect(fold('a b')).toBe('a b');
    expect(fold('silaaaah')).toBe('silah');
    expect(fold('si\u200Blah ko\u00ADkain')).toBe('silah kokain');
  });

  it('Kiril: transliterasyon ve karışık kelimede görsel benzerler', () => {
    expect(fold('Оръжие и патрони', 'bg')).toBe('orazhie i patroni');
    expect(fold('кокаin', 'bg')).toBe('kokain');
    // "р" Latin "p" gibi görünür: karışık kelimede p sayılır.
    expect(fold('раypal')).toBe('paypal');
    expect(fold('Ｓｉｌａｈ')).toBe('silah');
  });
});

const rule = (over: Partial<RuleRow> & Pick<RuleRow, 'id' | 'term'>): RuleRow => ({
  locale: null,
  wholeWord: false,
  action: 'REVIEW',
  reason: 'OTHER',
  ...over,
});

const rules = compileRules([
  rule({ id: 'kokain', term: 'kokain', action: 'BLOCK', reason: 'DRUGS' }),
  rule({ id: 'esrar', term: 'esrar', wholeWord: true, action: 'BLOCK', reason: 'DRUGS' }),
  rule({ id: 'kimlik', term: 'sahte kimlik', locale: 'tr', reason: 'FAKE_DOCUMENTS' }),
  rule({ id: 'pasport', term: 'фалшив паспорт', locale: 'bg', reason: 'FAKE_DOCUMENTS' }),
  rule({ id: 'tabanca', term: 'tabanca', locale: 'tr', reason: 'WEAPONS' }),
  rule({ id: 'kisa', term: 'x silah', reason: 'WEAPONS' }),
]);

describe('matchTerms', () => {
  const ids = (text: string, locale: 'tr' | 'bg' = 'tr') =>
    matchTerms(foldWords(text, locale), rules).map((h) => h.ruleId);

  it('kelime başı eşleşme: ekler yakalanır', () => {
    expect(ids('Sahte kimlikler yapılır')).toEqual(['kimlik']);
    expect(ids('фалшиви паспорти', 'bg')).toEqual(['pasport']);
    expect(ids('k0ka1n var')).toEqual(['kokain']);
  });

  it('tam kelime kuralı: esrar ≠ esrarengiz', () => {
    expect(ids('esrarengiz bir roman')).toEqual([]);
    expect(ids('esrar satılır')).toEqual(['esrar']);
  });

  it('kelime ortası eşleşmez, ilk kelimesi kısa kural derlenmez', () => {
    expect(ids('boya tabancası')).toEqual(['tabanca']);
    expect(ids('antikokain kampanyası')).toEqual([]);
    expect(rules.size).toBe(5);
  });

  it('alıntı: eşleşmenin iki yanındaki kelimeler', () => {
    const text = 'ka kb kc kd ke kf kg kokain la lb lc ld le lf lg';
    const [hit] = matchTerms(foldWords(text, 'tr'), rules);
    expect(hit?.excerpt).toBe('kb kc kd ke kf kg kokain la lb lc ld le lf');
  });

  it('foldRule kaydedilen biçim', () => {
    expect(foldRule('Sahte  KİMLİK', 'tr')).toBe('sahte kimlik');
    expect(foldRule('Фалшив паспорт', 'bg')).toBe('falshiv pasport');
  });
});

describe('scanFields ve blocking', () => {
  it('iletişim bilgisi önce, sonra engelleyen kural', () => {
    const result = scanFields(
      [
        { field: 'title', text: 'Temiz tabanca' },
        { field: 'description', text: 'kokain yok, 0532 123 45 67' },
        { field: 'neighborhood', text: '  ' },
      ],
      'tr',
      rules,
    );
    expect(result.contacts).toEqual([{ field: 'description', kind: 'phone' }]);
    expect(result.terms.map((t) => [t.field, t.ruleId])).toEqual([
      ['title', 'tabanca'],
      ['description', 'kokain'],
    ]);
    expect(blocking(result)).toEqual({ type: 'contact', field: 'description', kind: 'phone' });
    expect(blocking({ contacts: [], terms: result.terms })).toEqual({
      type: 'prohibited',
      field: 'description',
      reason: 'DRUGS',
    });
    expect(blocking({ contacts: [], terms: result.terms.slice(0, 1) })).toBeNull();
  });
});
