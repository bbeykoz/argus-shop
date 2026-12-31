import { GARAGE_FORMS } from '@argus/config';
import {
  changeSinceFirst,
  daysBetween,
  pickFields,
  reminderDue,
  sameThing,
  weeklyHistory,
  yearLater,
} from './garage-rules.js';

const day = (text: string) => new Date(`${text}T00:00:00Z`);

describe('reminderDue', () => {
  const STEPS = [30, 7, 1];
  it('her basamak bir kez; geç eklenen tarih yalnızca en yakın basamağı alır', () => {
    expect(reminderDue(31, null, STEPS)).toBeNull();
    expect(reminderDue(30, null, STEPS)).toBe(30);
    expect(reminderDue(20, 30, STEPS)).toBeNull();
    expect(reminderDue(7, 30, STEPS)).toBe(7);
    expect(reminderDue(5, null, STEPS)).toBe(7);
    expect(reminderDue(1, 7, STEPS)).toBe(1);
    expect(reminderDue(0, 1, STEPS)).toBeNull();
    expect(reminderDue(0, 7, STEPS)).toBe(1);
  });

  it('geçmiş günde hatırlatma yok', () => {
    expect(reminderDue(-1, null, STEPS)).toBeNull();
  });
});

it('daysBetween: takvim günü farkı', () => {
  expect(daysBetween(day('2026-12-31'), day('2027-01-07'))).toBe(7);
  expect(daysBetween(day('2027-01-07'), day('2026-12-31'))).toBe(-7);
});

describe('alanlar', () => {
  const form = GARAGE_FORMS['vehicles.cars']!;
  it('yalnızca sorulan alanlar kalır', () => {
    expect(pickFields(form, { brand: 'bmw', km: 1, sunroof: true })).toEqual({
      brand: 'bmw',
      km: 1,
    });
  });

  it('kilometre değişince araç aynıdır, model değişince değildir', () => {
    expect(sameThing({ brand: 'bmw', km: 1 }, { brand: 'bmw', km: 2 })).toBe(true);
    expect(sameThing({ brand: 'bmw' }, { brand: 'bmw', model: '320i' })).toBe(false);
  });

  it('yearLater: bir yaş büyük ve bir yıl daha çok kilometre', () => {
    expect(yearLater({ year: 2020, km: 60_000 }, 15_000)).toEqual({ year: 2019, km: 75_000 });
    expect(yearLater({ year: 2020 }, 15_000)).toEqual({ year: 2019 });
    expect(yearLater({ rooms: '3-1' }, 15_000)).toBeNull();
  });
});

describe('geçmiş', () => {
  const values = [
    { week: day('2026-12-07'), medianMinor: 100n },
    { week: day('2026-12-21'), medianMinor: 120n },
  ];

  it('eksik hafta boş, bu hafta güncel değer', () => {
    expect(weeklyHistory(values, day('2026-12-28'), 125)).toEqual([
      { week: '2026-12-07', amountMinor: 100 },
      { week: '2026-12-14', amountMinor: null },
      { week: '2026-12-21', amountMinor: 120 },
      { week: '2026-12-28', amountMinor: 125 },
    ]);
    expect(weeklyHistory([], day('2026-12-28'), null)).toEqual([]);
  });

  it('ilk kayıttan bugüne değişim; tek haftada yok', () => {
    expect(changeSinceFirst(weeklyHistory(values, day('2026-12-28'), 125))).toEqual({
      since: '2026-12-07',
      amountMinor: 25,
      basisPoints: 2_500,
    });
    expect(changeSinceFirst(weeklyHistory([], day('2026-12-28'), 125))).toBeNull();
  });
});
