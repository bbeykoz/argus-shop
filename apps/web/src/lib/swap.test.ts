import { describe, expect, it } from 'vitest';
import { swapBalance, swapTilt } from './swap';

describe('takas masası', () => {
  it('fark ve farkı ödeyen', () => {
    expect(swapBalance(900, 650)).toEqual({ amountMinor: 250, payer: 'ME' });
    expect(swapBalance(650, 900)).toEqual({ amountMinor: 250, payer: 'THEM' });
    expect(swapBalance(900, 900)).toEqual({ amountMinor: 0, payer: null });
  });

  it('fark ödenince terazi dengede; eksik kalan taraf yukarıda', () => {
    expect(swapTilt(900, 650, swapBalance(900, 650))).toBe(0);
    expect(swapTilt(650, 900, swapBalance(650, 900))).toBe(0);
    expect(swapTilt(900, 650, { amountMinor: 0, payer: null })).toBeLessThan(0);
    expect(swapTilt(100, 9_000, { amountMinor: 0, payer: null })).toBe(14);
    expect(swapTilt(0, 0, { amountMinor: 0, payer: null })).toBe(0);
  });
});
