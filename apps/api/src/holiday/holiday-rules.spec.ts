import { isAway, returnAt, returnDays, sellsWhileAway } from './holiday-rules.js';

const ZONE = 'Europe/Istanbul';
/** İstanbul'da 1 Ocak 01:30; UTC'de hâlâ 31 Aralık. */
const NOW = new Date('2026-12-31T22:30:00Z');

describe('tatil kuralları', () => {
  it('tatil dönüş anında biter', () => {
    expect(isAway(null, NOW)).toBe(false);
    expect(isAway(undefined, NOW)).toBe(false);
    expect(isAway(NOW, NOW)).toBe(false);
    expect(isAway(new Date(NOW.getTime() + 1), NOW)).toBe(true);
  });

  it('günler yerel takvimdedir: en erken yarın, en geç ayardaki gün', () => {
    expect(returnDays(NOW, ZONE, 60)).toEqual({ min: '2027-01-02', max: '2027-03-02' });
  });

  it('dönüş anı seçilen günün yerel başlangıcıdır', () => {
    expect(returnAt('2027-01-02', NOW, ZONE, 60)?.toISOString()).toBe('2027-01-01T21:00:00.000Z');
    // Yaz saatine geçilen Bulgaristan: gün başı UTC+2'den UTC+3'e kayar.
    const spring = new Date('2027-03-20T10:00:00Z');
    expect(returnAt('2027-03-28', spring, 'Europe/Sofia', 60)?.toISOString()).toBe(
      '2027-03-27T22:00:00.000Z',
    );
    expect(returnAt('2027-03-29', spring, 'Europe/Sofia', 60)?.toISOString()).toBe(
      '2027-03-28T21:00:00.000Z',
    );
  });

  it('aralık dışındaki ve takvimde olmayan gün geçersiz', () => {
    for (const day of ['2027-01-01', '2027-03-03', '2027-02-30', 'x']) {
      expect(returnAt(day, NOW, ZONE, 60)).toBeNull();
    }
  });

  it('yalnızca anında teslimli dijital ilan tatilde satılır', () => {
    expect(sellsWhileAway('DIGITAL', { deliveryType: 'instant' })).toBe(true);
    expect(sellsWhileAway('DIGITAL', { deliveryType: 'manual' })).toBe(false);
    expect(sellsWhileAway('PHYSICAL', {})).toBe(false);
  });
});
