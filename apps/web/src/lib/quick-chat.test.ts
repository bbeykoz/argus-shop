import { describe, expect, it } from 'vitest';
import { LOCALES } from '@argus/types';
import { getMessages } from '@argus/i18n';
import {
  buyerQuestions,
  chatFacts,
  knownAnswer,
  openQuestion,
  quickTexts,
  sellerReplies,
  type ChatFacts,
} from './quick-chat';

const CAR: ChatFacts = {
  categoryKey: 'vehicles.cars',
  damage: false,
  dues: null,
  swap: false,
  negotiable: true,
  shipping: false,
  safePayment: false,
};
const texts = quickTexts(LOCALES.map((locale) => getMessages(locale).web.messages.quick));

describe('sohbette hazır sorular', () => {
  it('ilandan yalnızca yazılı bilgi okunur', () => {
    const listing = {
      category: { id: 'k', listingType: 'VEHICLE', path: [{ key: 'vehicles.cars' }] },
      attributes: [
        { key: 'damageRecord', value: false, unit: null },
        { key: 'dues', value: 1500, unit: '₺' },
      ],
      swap: true,
      negotiable: false,
      delivery: ['SHIPPING'],
      safePayment: true,
    } as never;
    expect(chatFacts(listing)).toEqual({
      categoryKey: 'vehicles.cars',
      damage: false,
      dues: { amount: 1500, unit: '₺' },
      swap: true,
      negotiable: false,
      shipping: true,
      safePayment: true,
    });
  });

  it('ilanda yazan soru ilandan yanıtlanır, yazmayan satıcıya sorulur', () => {
    expect(knownAnswer('damage', CAR)).toBe('damageNone');
    expect(knownAnswer('damage', { ...CAR, damage: null })).toBeNull();
    expect(knownAnswer('swap', CAR)).toBeNull();
    expect(knownAnswer('lastPrice', CAR)).toBe('negotiable');
    expect(knownAnswer('damage', null)).toBeNull();
  });

  it('Güvenli Öde kapalıysa sorusu da yok', () => {
    const goods = { ...CAR, categoryKey: 'secondHand.home' };
    expect(buyerQuestions(goods)).not.toContain('safePay');
    expect(buyerQuestions({ ...goods, safePayment: true })).toContain('safePay');
    expect(buyerQuestions(null)).toContain('safePay');
  });

  it('satıcı son sorunun yanıtını görür; ilanıyla çelişen yanıt önerilmez', () => {
    expect(sellerReplies('damage', CAR)).toEqual(['damageNone', 'thanks']);
    expect(sellerReplies('swap', CAR)).toEqual(['swapYes', 'swapNo', 'thanks']);
    expect(sellerReplies(null, CAR)).toEqual(['stillAvailable', 'thanks']);
    expect(sellerReplies('dues', CAR)).toEqual(['stillAvailable', 'thanks']);
    expect(sellerReplies('dues', { ...CAR, dues: { amount: 1, unit: null } })).toEqual([
      'duesListed',
      'thanks',
    ]);
  });

  it('başka dilde yazılmış hazır soru da tanınır; yanıtlanmış soru açık değildir', () => {
    const bg = getMessages('bg').web.messages.quick.damage;
    const asked = { fromMe: false, body: bg };
    expect(openQuestion([asked], texts)).toBe('damage');
    expect(openQuestion([asked, { fromMe: true, body: 'x' }], texts)).toBeNull();
    expect(openQuestion([{ fromMe: false, body: 'toString' }], texts)).toBeNull();
    expect(openQuestion([], texts)).toBeNull();
  });

  it('hiçbir hazır metin iki anlama gelmez', () => {
    for (const locale of LOCALES) {
      const values = Object.values(getMessages(locale).web.messages.quick);
      expect(new Set(values).size).toBe(values.length);
    }
  });
});
