import { getMarketConfig } from '@argus/config';
import { describe, expect, it } from 'vitest';
import {
  appealDeadline,
  endsAtFor,
  isActive,
  type PenaltyRow,
  standingOf,
  suggestLevel,
} from './penalty-rules.js';

const NOW = new Date('2026-12-10T12:00:00Z');
const DAY = 86_400_000;
const config = getMarketConfig('TR').penalties;
const at = (days: number) => new Date(NOW.getTime() + days * DAY);

function row(over: Partial<PenaltyRow> = {}): PenaltyRow {
  return {
    level: 'RESTRICTION',
    reason: 'SPAM',
    startsAt: at(-1),
    endsAt: at(6),
    revokedAt: null,
    createdAt: at(-1),
    ...over,
  };
}

describe('isActive', () => {
  it('kaldırılmamış, başlamış ve süresi dolmamış', () => {
    expect(isActive(row(), NOW)).toBe(true);
    expect(isActive(row({ endsAt: null }), NOW)).toBe(true);
    expect(isActive(row({ endsAt: NOW }), NOW)).toBe(false);
    expect(isActive(row({ startsAt: at(1) }), NOW)).toBe(false);
    expect(isActive(row({ revokedAt: at(-0.5) }), NOW)).toBe(false);
  });
});

describe('standingOf', () => {
  it('yaptırım yoksa veya yalnızca uyarı varsa etkin', () => {
    expect(standingOf([], NOW)).toEqual({ status: 'ACTIVE', until: null });
    expect(standingOf([row({ level: 'WARNING', endsAt: null })], NOW).status).toBe('ACTIVE');
  });

  it('en ağır etkin yaptırım: kapatma > askı > kısıtlama', () => {
    const restriction = row({ endsAt: at(20) });
    const suspension = row({ level: 'SUSPENSION', endsAt: at(5) });
    expect(standingOf([restriction, suspension], NOW)).toEqual({
      status: 'SUSPENDED',
      until: at(5),
    });
    expect(standingOf([suspension, row({ level: 'BAN', endsAt: null })], NOW)).toEqual({
      status: 'BANNED',
      until: null,
    });
  });

  it('aynı seviyede en geç bitiş; süresiz olan baskın', () => {
    expect(standingOf([row({ endsAt: at(2) }), row({ endsAt: at(9) })], NOW).until).toEqual(at(9));
    expect(standingOf([row({ endsAt: at(2) }), row({ endsAt: null })], NOW).until).toBeNull();
  });

  it('süresi dolan veya kaldırılan yaptırım sayılmaz', () => {
    const expired = row({ level: 'SUSPENSION', endsAt: at(-0.1) });
    const revoked = row({ level: 'BAN', endsAt: null, revokedAt: at(-0.2) });
    expect(standingOf([expired, revoked, row()], NOW)).toEqual({
      status: 'RESTRICTED',
      until: at(6),
    });
  });
});

describe('suggestLevel', () => {
  it('geçmiş yoksa uyarı; sonra bir üst basamak; en çok kapatma', () => {
    expect(suggestLevel([], 'SPAM', config, NOW)).toBe('WARNING');
    expect(suggestLevel([row({ level: 'WARNING' })], 'SPAM', config, NOW)).toBe('RESTRICTION');
    expect(suggestLevel([row({ level: 'SUSPENSION' })], 'SPAM', config, NOW)).toBe('BAN');
    expect(suggestLevel([row({ level: 'BAN' })], undefined, config, NOW)).toBe('BAN');
  });

  it('kaldırılan ve geçmiş süresinden eski yaptırım sayılmaz', () => {
    const old = row({ level: 'SUSPENSION', createdAt: at(-config.historyDays - 1) });
    const revoked = row({ level: 'SUSPENSION', revokedAt: at(-0.5) });
    expect(suggestLevel([old, revoked], 'SPAM', config, NOW)).toBe('WARNING');
  });

  it('ağır ihlal en az askıya almadır', () => {
    expect(config.severeReasons).toContain('FRAUD');
    expect(suggestLevel([], 'FRAUD', config, NOW)).toBe('SUSPENSION');
    expect(suggestLevel([row({ level: 'SUSPENSION' })], 'FRAUD', config, NOW)).toBe('BAN');
  });
});

describe('endsAtFor ve appealDeadline', () => {
  it('süreli seviyede verilen gün veya market varsayılanı; diğerlerinde bitiş yok', () => {
    expect(endsAtFor('RESTRICTION', 3, config, NOW)).toEqual(at(3));
    expect(endsAtFor('SUSPENSION', undefined, config, NOW)).toEqual(
      at(config.defaultDays.SUSPENSION),
    );
    expect(endsAtFor('WARNING', 3, config, NOW)).toBeNull();
    expect(endsAtFor('BAN', undefined, config, NOW)).toBeNull();
  });

  it('itiraz süresi en az altı ay (DSA md. 20)', () => {
    expect(config.appealDays).toBeGreaterThanOrEqual(180);
    expect(appealDeadline(NOW, config)).toEqual(at(config.appealDays));
  });
});
