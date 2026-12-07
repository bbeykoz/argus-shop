import { describe, expect, it } from 'vitest';
import { circleRing, deepestPoint } from './geo';

describe('harita yardımcıları', () => {
  it('daire kapalı halkadır ve yarıçapı korur', () => {
    const ring = circleRing(42.69, 23.32, 1000, 8);
    expect(ring).toHaveLength(9);
    expect(ring[0]).toEqual(ring[8]);
    const [lng, lat] = ring[2]!;
    expect(lng).toBeCloseTo(23.32, 6);
    expect((lat - 42.69) * 111_320).toBeCloseTo(1000, 0);
  });

  it('koordinatı olan en alt birim', () => {
    const chain = [
      { lat: 42.69, lng: 23.32 },
      { lat: 42.7, lng: 23.3 },
      { lat: null, lng: null },
    ];
    expect(deepestPoint(chain)).toEqual({ lat: 42.7, lng: 23.3 });
    expect(deepestPoint([{ lat: null, lng: 1 }])).toBeNull();
  });
});
