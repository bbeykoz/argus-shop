import { describe, expect, it } from 'vitest';
import { normalizeInviteCode } from './invites.js';

describe('normalizeInviteCode', () => {
  it('büyük harfe çevirir, bozuk kodu reddeder', () => {
    expect(normalizeInviteCode(' ab12cd34 ')).toBe('AB12CD34');
    for (const bad of ['AB12CD3', 'AB12CD345', 'AB12CDI4', '', undefined, ['AB12CD34']]) {
      expect(normalizeInviteCode(bad)).toBeNull();
    }
  });
});
