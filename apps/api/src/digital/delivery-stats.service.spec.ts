import { medianSeconds, type DeliveryStatsRow } from './delivery-stats.service.js';

const row = (values: Partial<DeliveryStatsRow>): DeliveryStatsRow => ({
  id: 'a',
  ownCount: null,
  ownMedian: null,
  alikeCount: null,
  alikeMedian: null,
  ...values,
});
const rules = { minOrders: 3 };

describe('medianSeconds', () => {
  it('ilanın kendi teslimleri yeterliyse onlar kullanılır', () => {
    const own = { ownCount: 3, ownMedian: 38.4, alikeCount: 90, alikeMedian: 600 };
    expect(medianSeconds(row(own), rules)).toBe(38);
  });

  it('kendi teslimi azsa satıcının aynı türdeki teslimleri; o da azsa gösterilmez', () => {
    const few = { ownCount: 2, ownMedian: 5, alikeCount: 4, alikeMedian: 120 };
    expect(medianSeconds(row(few), rules)).toBe(120);
    expect(medianSeconds(row({ ...few, alikeCount: 2 }), rules)).toBeNull();
    expect(medianSeconds(row({}), rules)).toBeNull();
    expect(medianSeconds(undefined, rules)).toBeNull();
  });

  it('aynı saniyede teslim 0 olur, eksiye düşmez', () => {
    expect(medianSeconds(row({ ownCount: 5, ownMedian: -0.2 }), rules)).toBe(0);
  });
});
