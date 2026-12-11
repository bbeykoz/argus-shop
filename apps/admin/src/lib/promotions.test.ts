import { describe, expect, it } from 'vitest';
import { promotionFilter, promotionQuery } from './promotions';

describe('doping satışları süzgeci', () => {
  it('bilinen durum ve ay; ödenmiş varsayılan, sorguya yazılmaz', () => {
    expect(promotionFilter({ status: 'FAILED', period: '2027-01' })).toEqual({
      status: 'FAILED',
      period: '2027-01',
    });
    expect(promotionFilter({ status: 'PAID', period: '2027-13' })).toEqual({});
    expect(promotionFilter({ status: 'NOPE' })).toEqual({});
    expect(promotionQuery({ status: 'PENDING', period: '2027-01' }, 2)).toBe(
      '?status=PENDING&period=2027-01&page=2',
    );
    expect(promotionQuery({}, 0)).toBe('');
  });
});
