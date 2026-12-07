import { describe, expect, it } from 'vitest';
import { decodeId, encodeId } from './ids.js';

const uuid = '0193a5b2-7c1e-7f00-8a00-0123456789ab';

describe('encodeId / decodeId', () => {
  it('marketi önek olarak ekler ve geri çözer', () => {
    const id = encodeId('BG', uuid.toUpperCase());
    expect(id).toBe(`bg_${uuid}`);
    expect(decodeId(id)).toEqual({ market: 'BG', uuid });
  });

  it('geçersiz UUID ile kodlamayı reddeder', () => {
    expect(() => encodeId('TR', 'x')).toThrow(RangeError);
  });

  it('geçersiz kimlikleri reddeder', () => {
    for (const bad of ['', 'tr', `de_${uuid}`, `tr-${uuid}`, `tr_${uuid}x`, `trr_${uuid}`, uuid]) {
      expect(decodeId(bad)).toBeUndefined();
    }
  });
});
