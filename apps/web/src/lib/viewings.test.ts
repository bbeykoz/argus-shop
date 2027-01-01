import { getMarketConfig } from '@argus/config';
import { describe, expect, it } from 'vitest';
import {
  calendarFile,
  calendarHref,
  dayPart,
  hasViewings,
  pickerDays,
  plannerDays,
  presetTimes,
} from './viewings';

const { viewings, timeZone } = getMarketConfig('TR');
// 4 Ocak 2027 Pazartesi, 12.00.
const NOW = new Date('2027-01-04T09:00:00Z');

describe('alıcının günleri', () => {
  it('saatler yerel güne göre ayrılır', () => {
    const days = pickerDays(
      [
        { id: 'a', startsAt: '2027-01-05T11:30:00.000Z' },
        { id: 'b', startsAt: '2027-01-05T15:00:00.000Z' },
        { id: 'c', startsAt: '2027-01-06T06:00:00.000Z' },
      ],
      timeZone,
      'tr',
    );
    expect(days.map((day) => [day.key, day.number, day.slots])).toEqual([
      [
        '2027-01-05',
        '5',
        [
          { id: 'a', hour: '14:30' },
          { id: 'b', hour: '18:00' },
        ],
      ],
      ['2027-01-06', '6', [{ id: 'c', hour: '09:00' }]],
    ]);
    expect(days[0]!.full).toContain('Salı');
  });
});

describe('satıcının ızgarası', () => {
  const booked = { startsAt: '2027-01-05T15:00:00.000Z', booked: true };
  const days = plannerDays(viewings, [booked], timeZone, 'tr', NOW);

  it('geçen saat açılamaz, alınmış saat işaretlidir', () => {
    expect(days).toHaveLength(viewings.daysAhead);
    const [monday, tuesday] = days;
    const cell = (day: typeof monday, hour: string) => day!.cells.find((c) => c.hour === hour)!;
    expect(cell(monday, '12:30').time).toBeNull();
    expect(cell(monday, '14:30').time).toBe('2027-01-04T11:30:00.000Z');
    expect(cell(tuesday, '18:00')).toMatchObject({ booked: true });
  });

  it('hazır seçimler alınmış saati atlar', () => {
    const evenings = presetTimes('evenings', days);
    expect(evenings).toContain('2027-01-05T15:30:00.000Z');
    expect(evenings).not.toContain(booked.startsAt);
    const weekend = presetTimes('weekend', days);
    expect(weekend[0]).toBe('2027-01-09T08:00:00.000Z');
    expect(weekend.every((time) => [0, 6].includes(new Date(time).getUTCDay()))).toBe(true);
  });

  it('günün bölümü saatten gelir', () => {
    expect(['09:00', '11:30', '12:00', '17:00'].map(dayPart)).toEqual([
      'morning',
      'morning',
      'afternoon',
      'evening',
    ]);
  });
});

describe('takvim dosyası', () => {
  it('başlangıç, bitiş, yer ve kaçışlı metin taşır; satırlar kısadır', () => {
    const file = calendarFile(
      { id: 's1', startsAt: '2027-01-05T11:30:00.000Z', note: 'Moda Cad. No: 5, kapının önü' },
      'Gezme: Kadıköy, 3+1 daire',
      30,
      NOW,
    );
    expect(file).toContain('DTSTART:20270105T113000Z\r\n');
    expect(file).toContain('DTEND:20270105T120000Z\r\n');
    const unfolded = file.replaceAll('\r\n ', '');
    expect(unfolded).toContain('SUMMARY:Gezme: Kadıköy\\, 3+1 daire');
    expect(unfolded).toContain('LOCATION:Moda Cad. No: 5\\, kapının önü');
    const lengths = file.split('\r\n').map((line) => new TextEncoder().encode(line).length);
    expect(Math.max(...lengths)).toBeLessThanOrEqual(75);
    expect(calendarHref(file)).toMatch(/^data:text\/calendar;charset=utf-8,BEGIN%3AVCALENDAR/);
  });

  it('not yoksa yer satırı yazılmaz', () => {
    const viewing = { id: 's1', startsAt: '2027-01-05T11:30:00.000Z', note: null };
    expect(calendarFile(viewing, 'Daire', 30, NOW)).not.toContain('LOCATION');
  });
});

it('randevu yalnızca açık kategorilerde', () => {
  expect(hasViewings(viewings, ['realEstate', 'realEstate.housing'])).toBe(true);
  expect(hasViewings(viewings, ['realEstate.housing.sale'])).toBe(true);
  expect(hasViewings(viewings, ['vehicles', 'vehicles.cars'])).toBe(false);
  expect(hasViewings({ ...viewings, enabled: false }, ['realEstate'])).toBe(false);
});
