import { MARKETS } from '@argus/types';
import { describe, expect, it } from 'vitest';
import { BUDGET_CATEGORIES, BUDGET_MODES, BUDGET_SCALES } from './budget-finder.config.js';
import { WORLDS } from './worlds.config.js';

describe('bütçe bulucu ayarı', () => {
  it.each(MARKETS.flatMap((market) => BUDGET_MODES.map((mode) => [market, mode] as const)))(
    '%s %s: duraklar artar, açılış durağı ölçeğin içindedir',
    (market, mode) => {
      const { steps, start } = BUDGET_SCALES[market][mode];
      expect(steps).toEqual([...new Set(steps)].sort((a, b) => a - b));
      expect(steps.every((step) => Number.isInteger(step) && step > 0)).toBe(true);
      expect(steps[start]).toBeDefined();
    },
  );

  it('kategoriler Vasıta & Emlak dünyasındandır', () => {
    const roots = WORLDS.find((world) => world.id === 'classifieds')!.rootKeys;
    for (const key of Object.values(BUDGET_CATEGORIES).flat()) {
      expect(roots, key).toContain(key.split('.')[0]);
    }
  });
});
