import { describe, expect, it } from 'vitest';
import { durationParts } from './store';

describe('durationParts', () => {
  it('2 saate kadar dakika, 2 güne kadar saat, sonra gün', () => {
    expect(durationParts(4)).toEqual({ unit: 'minutes', value: 4 });
    expect(durationParts(119)).toEqual({ unit: 'minutes', value: 119 });
    expect(durationParts(120)).toEqual({ unit: 'hours', value: 2 });
    expect(durationParts(600)).toEqual({ unit: 'hours', value: 10 });
    expect(durationParts(95)).toEqual({ unit: 'minutes', value: 95 });
    expect(durationParts(47 * 60 + 30)).toEqual({ unit: 'hours', value: 47.5 });
    expect(durationParts(3 * 24 * 60)).toEqual({ unit: 'days', value: 3 });
    expect(durationParts(2 * 24 * 60 + 360)).toEqual({ unit: 'days', value: 2.3 });
  });
});
