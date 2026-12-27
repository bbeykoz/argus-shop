import { describe, expect, it } from 'vitest';
import {
  actorKind,
  flagCodeKey,
  flaggedFilter,
  parseFraudExcerpt,
  ruleBody,
  ruleQuery,
  sortedReasons,
  videoDecisions,
} from './moderation';

const form = (entries: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(entries)) data.set(name, value);
  return data;
};

describe('moderasyon yardımcıları', () => {
  it('bayrak kodu: yasaklı içerik nedenleri ortak çeviriden, diğerleri panelden', () => {
    expect(flagCodeKey('WEAPONS')).toBe('moderation.reasons.WEAPONS');
    expect(flagCodeKey('CONTACT_LINK')).toBe('admin.moderation.flagCodes.CONTACT_LINK');
    expect(flagCodeKey('REPORTS')).toBe('admin.moderation.flagCodes.REPORTS');
  });

  it('olayı yapan: sistem, satıcı veya personel', () => {
    expect(actorKind(null, 's1')).toBe('system');
    expect(actorKind('s1', 's1')).toBe('seller');
    expect(actorKind('m1', 's1')).toBe('staff');
  });

  it('şikâyet nedenleri çoktan aza, eşitlikte ada göre; sıfırlar atlanır', () => {
    expect(sortedReasons({ OTHER: 1, FRAUD: 3, DUPLICATE: 1, OFFENSIVE: 0 })).toEqual([
      ['FRAUD', 3],
      ['DUPLICATE', 1],
      ['OTHER', 1],
    ]);
    expect(sortedReasons({})).toEqual([]);
  });

  it('kuyruk süzgeci yalnızca true/false kabul eder', () => {
    expect(flaggedFilter('true')).toBe('true');
    expect(flaggedFilter('false')).toBe('false');
    expect(flaggedFilter('yes')).toBeUndefined();
    expect(flaggedFilter(['true'])).toBeUndefined();
    expect(flaggedFilter(undefined)).toBeUndefined();
  });
});

describe('kural formu', () => {
  it('oluşturma: dil boşsa tüm diller, etkinlik gönderilmez', () => {
    expect(
      ruleBody(
        form({ term: '  silah ', locale: '', action: 'BLOCK', reason: 'WEAPONS' }),
        'create',
      ),
    ).toEqual({
      term: 'silah',
      locale: null,
      wholeWord: false,
      action: 'BLOCK',
      reason: 'WEAPONS',
    });
  });

  it('güncelleme: tam kelime ve etkinlik kutuları', () => {
    expect(
      ruleBody(
        form({
          term: 'оръжие',
          locale: 'bg',
          wholeWord: 'on',
          action: 'REVIEW',
          reason: 'OTHER',
          active: 'on',
        }),
        'update',
      ),
    ).toEqual({
      term: 'оръжие',
      locale: 'bg',
      wholeWord: true,
      action: 'REVIEW',
      reason: 'OTHER',
      active: true,
    });
    expect(ruleBody(form({ term: 'x', action: 'BLOCK', reason: 'OTHER' }), 'update')).toMatchObject(
      { active: false },
    );
  });

  it('liste süzgeci: boş ve bilinmeyen değerler atlanır', () => {
    expect(ruleQuery({})).toBe('');
    expect(ruleQuery({ q: '  ', reason: 'WEAPONS', active: 'true', page: '2' })).toBe(
      '?reason=WEAPONS&active=true',
    );
    expect(ruleQuery({ q: ' tabanca ', cursor: 'abc', action: ['BLOCK'] })).toBe(
      '?q=tabanca&cursor=abc',
    );
  });
});

it('video kararı: onay yalnızca beklerken, ret yayındakine de', () => {
  expect(videoDecisions('PENDING_REVIEW')).toEqual({ approve: true, reject: true });
  expect(videoDecisions('READY')).toEqual({ approve: false, reject: true });
  expect(videoDecisions('FAILED')).toEqual({ approve: false, reject: false });
});

describe('parseFraudExcerpt', () => {
  it('skor ve sinyal kodları; biçim tutmazsa null', () => {
    expect(parseFraudExcerpt('75: NEW_SELLER_HIGH_AMOUNT, SHARED_DEVICE')).toEqual({
      score: 75,
      codes: ['NEW_SELLER_HIGH_AMOUNT', 'SHARED_DEVICE'],
    });
    expect(parseFraudExcerpt('serbest metin')).toBeNull();
  });
});
