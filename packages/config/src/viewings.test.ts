import { describe, expect, it } from 'vitest';
import { getMarketConfig } from './markets.js';
import { isViewingTime, localParts, viewingDays, viewingHours, zonedTime } from './viewings.js';

const ISTANBUL = 'Europe/Istanbul';
const SOFIA = 'Europe/Sofia';

describe('saat ızgarası', () => {
  it('ilk saatten başlar, son randevu kapanış saatinde biter', () => {
    expect(viewingHours({ firstHour: 9, lastHour: 11, slotMinutes: 30 })).toEqual([
      '09:00',
      '09:30',
      '10:00',
      '10:30',
    ]);
    expect(viewingHours({ firstHour: 9, lastHour: 11, slotMinutes: 45 })).toEqual([
      '09:00',
      '09:45',
    ]);
  });

  it('günler yerel takvimden gelir', () => {
    // UTC'de 31 Aralık, İstanbul'da 1 Ocak.
    const now = new Date('2026-12-31T22:30:00Z');
    expect(viewingDays(now, ISTANBUL, 2)).toEqual(['2027-01-01', '2027-01-02']);
  });
});

describe('zonedTime', () => {
  it('yerel saati ana çevirir ve geri döner', () => {
    expect(zonedTime('2027-01-05', '14:30', ISTANBUL)?.toISOString()).toBe(
      '2027-01-05T11:30:00.000Z',
    );
    // Sofya yazın UTC+3, kışın UTC+2.
    expect(zonedTime('2027-07-05', '09:00', SOFIA)?.toISOString()).toBe('2027-07-05T06:00:00.000Z');
    expect(zonedTime('2027-01-05', '09:00', SOFIA)?.toISOString()).toBe('2027-01-05T07:00:00.000Z');
    expect(localParts(new Date('2027-07-05T06:00:00Z'), SOFIA)).toEqual({
      day: '2027-07-05',
      hour: '09:00',
    });
  });

  it('yaz saatine geçişte olmayan saat ve bozuk metin null döner', () => {
    expect(zonedTime('2027-03-28', '03:30', SOFIA)).toBeNull();
    expect(zonedTime('dün', '09:00', SOFIA)).toBeNull();
  });
});

describe('isViewingTime', () => {
  const { viewings, timeZone } = getMarketConfig('TR');
  const now = new Date('2027-01-04T09:00:00Z');
  const at = (day: string, hour: string) => zonedTime(day, hour, timeZone)!;

  it('ızgaradaki ve süresi içindeki saat açılabilir', () => {
    expect(isViewingTime(at('2027-01-05', '14:30'), viewings, timeZone, now)).toBe(true);
  });

  it('geçmiş, çok yakın, çok uzak ve ızgara dışı saat açılamaz', () => {
    expect(isViewingTime(at('2027-01-03', '14:30'), viewings, timeZone, now)).toBe(false);
    expect(isViewingTime(at('2027-01-04', '12:30'), viewings, timeZone, now)).toBe(false);
    expect(isViewingTime(at('2027-06-05', '14:30'), viewings, timeZone, now)).toBe(false);
    expect(isViewingTime(at('2027-01-05', '14:10'), viewings, timeZone, now)).toBe(false);
    expect(isViewingTime(at('2027-01-05', '03:00'), viewings, timeZone, now)).toBe(false);
    const late = new Date(at('2027-01-05', '14:30').getTime() + 5_000);
    expect(isViewingTime(late, viewings, timeZone, now)).toBe(false);
  });
});
