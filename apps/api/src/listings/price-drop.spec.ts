import { priceDrop, type PriceChange } from './price-drop.js';

const DAY = 86_400_000;
const now = new Date('2026-12-25T12:00:00Z');
const ago = (days: number) => new Date(now.getTime() - days * DAY);
const rules = { windowDays: 14, referenceDays: 30, minHeldDays: 7, minPercent: 5 };

/** Fiyat akışı: ilk fiyat ve [kaç gün önce, yeni fiyat] değişiklikleri. */
function history(first: number, ...steps: [daysAgo: number, price: number][]) {
  let price = first;
  const changes: PriceChange[] = steps.map(([daysAgo, next]) => {
    const change = {
      oldPriceMinor: BigInt(price),
      newPriceMinor: BigInt(next),
      createdAt: ago(daysAgo),
    };
    price = next;
    return change;
  });
  return { changes, priceMinor: BigInt(price) };
}
const drop = (publishedDaysAgo: number, first: number, ...steps: [number, number][]) => {
  const { changes, priceMinor } = history(first, ...steps);
  return priceDrop(changes, { priceMinor, publishedAt: ago(publishedDaysAgo) }, rules, now);
};

describe('priceDrop', () => {
  it('yeterince süren fiyattan yapılan indirim: önceki fiyat ve rozetin bitişi', () => {
    expect(drop(12, 1000, [2, 800])).toEqual({
      from: 1000,
      until: new Date(ago(2).getTime() + 14 * DAY),
    });
    expect(drop(12, 1000)).toBeNull();
  });

  it('indirimden önce şişirilen fiyat referans olmaz: son 30 günün en düşüğü', () => {
    expect(drop(60, 1000, [12, 1500], [2, 900])?.from).toBe(1000);
    // Şişirip eski fiyatın üstüne "indirmek" düşüş değildir.
    expect(drop(60, 1000, [12, 1500], [2, 1200])).toBeNull();
    expect(drop(60, 1000, [12, 1500], [2, 1000])).toBeNull();
    // Yüksek fiyat 30 günden uzun sürdüyse gerçek fiyattır.
    expect(drop(90, 1000, [40, 1500], [2, 1200])?.from).toBe(1500);
  });

  it('kısa süren fiyattan indirim sayılmaz', () => {
    expect(drop(3, 1000, [1, 800])).toBeNull();
    expect(drop(60, 1000, [5, 1500], [2, 900])).toBeNull();
  });

  it('eski indirim, sonradan artan fiyat ve küçük fark sayılmaz', () => {
    expect(drop(60, 1000, [15, 800])).toBeNull();
    expect(drop(60, 1000, [10, 800], [1, 850])).toBeNull();
    expect(drop(60, 1000, [2, 960])).toBeNull();
    expect(drop(60, 1000, [2, 950])?.from).toBe(1000);
  });

  it('art arda indirimlerde ilk fiyat; onun süresi geçince son indirim', () => {
    expect(drop(60, 1000, [3, 900], [1, 800])).toEqual({
      from: 1000,
      until: new Date(ago(3).getTime() + 14 * DAY),
    });
    expect(drop(60, 1000, [20, 900], [1, 800])?.from).toBe(900);
  });

  it('fiyatsız ya da hiç yayınlanmamış ilan', () => {
    const { changes } = history(1000, [2, 800]);
    expect(priceDrop(changes, { priceMinor: null, publishedAt: ago(60) }, rules, now)).toBeNull();
    expect(priceDrop(changes, { priceMinor: 800n, publishedAt: null }, rules, now)).toBeNull();
  });
});
