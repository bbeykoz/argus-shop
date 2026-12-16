import { describe, expect, it } from 'vitest';
import { reschedulesLeft, toLocalInput, zonedDateTime } from './appointment';

describe('zonedDateTime', () => {
  it('İstanbul (UTC+3) ve Sofya (kış UTC+2, yaz UTC+3) duvar saati', () => {
    expect(zonedDateTime('2026-12-20T14:30', 'Europe/Istanbul')?.toISOString()).toBe(
      '2026-12-20T11:30:00.000Z',
    );
    expect(zonedDateTime('2026-12-20T14:30', 'Europe/Sofia')?.toISOString()).toBe(
      '2026-12-20T12:30:00.000Z',
    );
    expect(zonedDateTime('2027-07-01T09:00', 'Europe/Sofia')?.toISOString()).toBe(
      '2027-07-01T06:00:00.000Z',
    );
  });

  it('geçersiz girdi null', () => {
    expect(zonedDateTime('2026-02-30T10:00', 'Europe/Istanbul')).toBeNull();
    expect(zonedDateTime('2026-12-20 10:00', 'Europe/Istanbul')).toBeNull();
    expect(zonedDateTime('', 'Europe/Istanbul')).toBeNull();
  });

  it('toLocalInput tersidir', () => {
    const at = new Date('2026-12-20T12:30:00Z');
    expect(toLocalInput(at, 'Europe/Sofia')).toBe('2026-12-20T14:30');
    expect(zonedDateTime(toLocalInput(at, 'Europe/Sofia'), 'Europe/Sofia')).toEqual(at);
  });
});

describe('reschedulesLeft', () => {
  it('ilk girişte null, sonra kalan hak', () => {
    expect(reschedulesLeft({ at: null, changes: 0 }, 2)).toBeNull();
    expect(reschedulesLeft({ at: '2026-12-20T12:30:00Z', changes: 1 }, 2)).toBe(1);
    expect(reschedulesLeft({ at: '2026-12-20T12:30:00Z', changes: 3 }, 2)).toBe(0);
  });
});
