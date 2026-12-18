import { describe, expect, it } from 'vitest';
import {
  isTimed,
  isUuid,
  pageOf,
  parseAppealDecision,
  parseDsaResolve,
  parsePenaltyForm,
  parseRevokeNote,
} from './penalties';

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const STATEMENT = 'İlanda IBAN paylaşıldı ve alıcı platform dışına yönlendirildi.';
const LISTING = '0193a5b2-7c1e-7f00-8a00-000000000010';

describe('parsePenaltyForm', () => {
  it('geçerli yaptırım; süre yalnızca süreli seviyede', () => {
    expect(
      parsePenaltyForm(
        form({ level: 'RESTRICTION', reason: 'SPAM', statement: STATEMENT, days: '5' }),
        365,
      ),
    ).toEqual({
      ok: true,
      value: { level: 'RESTRICTION', reason: 'SPAM', statement: STATEMENT, days: 5 },
    });
    expect(
      parsePenaltyForm(
        form({
          level: 'BAN',
          reason: 'FRAUD',
          statement: STATEMENT,
          days: '5',
          listingId: LISTING,
        }),
        365,
      ),
    ).toEqual({
      ok: true,
      value: { level: 'BAN', reason: 'FRAUD', statement: STATEMENT, listingId: LISTING },
    });
  });

  it('alan hataları', () => {
    expect(
      parsePenaltyForm(
        form({ level: 'X', reason: 'Y', statement: 'kısa', days: '0', listingId: 'bozuk' }),
        365,
      ),
    ).toEqual({
      ok: false,
      fields: {
        level: 'invalid_type',
        reason: 'invalid_type',
        statement: 'too_small',
        listingId: 'invalid_type',
      },
    });
    expect(
      parsePenaltyForm(
        form({ level: 'SUSPENSION', reason: 'SPAM', statement: STATEMENT, days: '400' }),
        365,
      ),
    ).toEqual({ ok: false, fields: { days: 'too_big' } });
    expect(
      parsePenaltyForm(
        form({ level: 'SUSPENSION', reason: 'SPAM', statement: STATEMENT, days: '1.5' }),
        365,
      ),
    ).toEqual({ ok: false, fields: { days: 'too_small' } });
    expect(
      parsePenaltyForm(form({ level: 'WARNING', reason: 'SPAM', statement: 'x'.repeat(2001) }), 1),
    ).toEqual({ ok: false, fields: { statement: 'too_big' } });
  });
});

describe('itiraz, kaldırma ve DSA kararı', () => {
  it('itiraz sonucu ve gerekçe', () => {
    expect(parseAppealDecision(form({ outcome: 'REVOKED', note: STATEMENT }))).toEqual({
      ok: true,
      value: { outcome: 'REVOKED', note: STATEMENT },
    });
    expect(parseAppealDecision(form({ outcome: 'X', note: 'kısa' }))).toEqual({
      ok: false,
      fields: { outcome: 'invalid_type', note: 'too_small' },
    });
  });

  it('kaldırma gerekçesi en az 10 karakter', () => {
    expect(parseRevokeNote(form({ note: 'Yanlış hesap.' }))).toEqual({
      ok: true,
      value: 'Yanlış hesap.',
    });
    expect(parseRevokeNote(form({ note: 'kısa' }))).toEqual({
      ok: false,
      fields: { note: 'too_small' },
    });
  });

  it('içerik kaldırmada ret kodu zorunlu; işlem yapılmadıysa kod gönderilmez', () => {
    expect(
      parseDsaResolve(
        form({ decision: 'CONTENT_REMOVED', note: STATEMENT, rejectCode: 'PROHIBITED_ITEM' }),
        365,
      ),
    ).toEqual({
      ok: true,
      value: { decision: 'CONTENT_REMOVED', note: STATEMENT, rejectCode: 'PROHIBITED_ITEM' },
    });
    expect(
      parseDsaResolve(form({ decision: 'NO_ACTION', note: STATEMENT, rejectCode: 'PRICE' }), 365),
    ).toEqual({ ok: true, value: { decision: 'NO_ACTION', note: STATEMENT } });
    expect(parseDsaResolve(form({ decision: 'CONTENT_REMOVED', note: STATEMENT }), 365)).toEqual({
      ok: false,
      fields: { rejectCode: 'invalid_type' },
    });
    expect(parseDsaResolve(form({ decision: '', note: '' }), 365)).toEqual({
      ok: false,
      fields: { decision: 'invalid_type', note: 'too_small' },
    });
  });

  it('DSA kararında yaptırım: işaretliyse ve içerik kaldırılıyorsa, önekli alanlarla', () => {
    const removed = {
      decision: 'CONTENT_REMOVED',
      note: STATEMENT,
      rejectCode: 'PROHIBITED_ITEM',
      withPenalty: 'on',
      'penalty.level': 'RESTRICTION',
      'penalty.reason': 'PROHIBITED_ITEM',
      'penalty.days': '7',
      'penalty.statement': STATEMENT,
    };
    expect(parseDsaResolve(form(removed), 365)).toEqual({
      ok: true,
      value: {
        decision: 'CONTENT_REMOVED',
        note: STATEMENT,
        rejectCode: 'PROHIBITED_ITEM',
        penalty: { level: 'RESTRICTION', reason: 'PROHIBITED_ITEM', days: 7, statement: STATEMENT },
      },
    });
    // İşaretsizse yaptırım alanları yok sayılır.
    expect(parseDsaResolve(form({ ...removed, withPenalty: '' }), 365)).toMatchObject({
      ok: true,
      value: { decision: 'CONTENT_REMOVED' },
    });
    expect(parseDsaResolve(form({ ...removed, withPenalty: '' }), 365)).not.toHaveProperty(
      'value.penalty',
    );
    // İşlem yapılmadı kararında yaptırım gönderilmez.
    expect(parseDsaResolve(form({ ...removed, decision: 'NO_ACTION' }), 365)).toEqual({
      ok: true,
      value: { decision: 'NO_ACTION', note: STATEMENT },
    });
    expect(
      parseDsaResolve(
        form({
          ...removed,
          'penalty.days': '400',
          'penalty.statement': 'kısa',
          'penalty.level': 'X',
        }),
        365,
      ),
    ).toEqual({
      ok: false,
      fields: { 'penalty.level': 'invalid_type', 'penalty.statement': 'too_small' },
    });
    expect(parseDsaResolve(form({ ...removed, 'penalty.days': '400' }), 365)).toEqual({
      ok: false,
      fields: { 'penalty.days': 'too_big' },
    });
  });

  it('yardımcılar', () => {
    expect(isTimed('SUSPENSION')).toBe(true);
    expect(isTimed('BAN')).toBe(false);
    expect(isUuid(LISTING)).toBe(true);
    expect(isUuid('x')).toBe(false);
    expect(pageOf('3')).toBe(3);
    expect(pageOf('-1')).toBe(0);
    expect(pageOf(undefined)).toBe(0);
  });
});
