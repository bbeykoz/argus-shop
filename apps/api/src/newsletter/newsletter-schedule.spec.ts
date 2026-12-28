import { isDue, localMoment } from './newsletter-schedule.js';

const config = { enabled: true, weekday: 4, hour: 10, maxItems: 6, minItems: 4 };

describe('localMoment', () => {
  it('gün, saat ve hafta marketin saat diliminde', () => {
    expect(localMoment(new Date('2026-12-24T07:30:00Z'), 'Europe/Istanbul')).toEqual({
      weekday: 4,
      hour: 10,
      week: '2026-W52',
    });
    // Aynı an Sofya'da bir saat geride.
    expect(localMoment(new Date('2026-12-24T07:30:00Z'), 'Europe/Sofia').hour).toBe(9);
    // UTC'de çarşamba, İstanbul'da perşembe.
    expect(localMoment(new Date('2026-12-23T22:00:00Z'), 'Europe/Istanbul')).toMatchObject({
      weekday: 4,
      hour: 1,
    });
  });

  it('yıl dönümünde ISO haftası perşembenin yılına aittir', () => {
    const week = (day: string) => localMoment(new Date(`${day}T12:00:00Z`), 'UTC').week;
    expect(week('2026-12-31')).toBe('2026-W53');
    expect(week('2027-01-03')).toBe('2026-W53');
    expect(week('2027-01-04')).toBe('2027-W01');
    expect(week('2024-12-30')).toBe('2025-W01');
  });
});

describe('isDue', () => {
  const moment = { weekday: 4, hour: 10, week: '2026-W52' };
  it('gününde, saatinde ve sonrasında; kapalıyken hiç', () => {
    expect(isDue(moment, config)).toBe(true);
    expect(isDue({ ...moment, hour: 15 }, config)).toBe(true);
    expect(isDue({ ...moment, hour: 9 }, config)).toBe(false);
    expect(isDue({ ...moment, weekday: 5 }, config)).toBe(false);
    expect(isDue(moment, { ...config, enabled: false })).toBe(false);
  });
});
