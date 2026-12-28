import { dropPercent, priceDrop, type PriceChange } from './price-drop.js';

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
  const listing = { priceMinor, publishedAt: ago(publishedDaysAgo), events: [] };
  return priceDrop(changes, listing, rules, now);
};

describe('dropPercent', () => {
  it('aşağı yuvarlar', () => {
    expect(dropPercent(1000, 800)).toBe(20);
    expect(dropPercent(299, 200)).toBe(33);
    expect(dropPercent(1000, 999)).toBe(0);
  });
});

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

  it('yalnızca yayında geçen süre sayılır: gizliyken yükseltilen fiyat referans olmaz', () => {
    const events = (...steps: [daysAgo: number, toStatus: string][]) =>
      steps.map(([daysAgo, toStatus]) => ({ toStatus, createdAt: ago(daysAgo) }));
    const at = (first: number, steps: [number, number][], ...status: [number, string][]) => {
      const { changes, priceMinor } = history(first, ...steps);
      const listing = { priceMinor, publishedAt: ago(90), events: events(...status) };
      return priceDrop(changes, listing, rules, now);
    };
    const hidden: [number, string][] = [
      [90, 'ACTIVE'],
      [40, 'PASSIVE'],
      [10, 'EXPIRED'],
    ];
    // 40 gün önce gizlendi, 200'e çıkarıldı, bugün yenilenip 100'e "indirildi".
    expect(
      at(
        100,
        [
          [39, 200],
          [1, 100],
        ],
        ...hidden,
        [1, 'ACTIVE'],
      ),
    ).toBeNull();
    // Yenilendikten sonra 9 gün 200'de kaldı: yayındaki son 30 günün en düşüğü yine 100.
    expect(
      at(
        100,
        [
          [39, 200],
          [1, 90],
        ],
        ...hidden,
        [10, 'ACTIVE'],
      )?.from,
    ).toBe(100);
    // Gizliyken denenip hiç görülmeyen düşük fiyat referansı düşürmez.
    expect(
      at(
        100,
        [
          [39, 50],
          [38, 100],
          [1, 80],
        ],
        ...hidden,
        [30, 'ACTIVE'],
      )?.from,
    ).toBe(100);
  });

  it('fiyatsız ya da hiç yayınlanmamış ilan', () => {
    const { changes } = history(1000, [2, 800]);
    expect(
      priceDrop(changes, { priceMinor: null, publishedAt: ago(60), events: [] }, rules, now),
    ).toBeNull();
    expect(
      priceDrop(changes, { priceMinor: 800n, publishedAt: null, events: [] }, rules, now),
    ).toBeNull();
  });
});
