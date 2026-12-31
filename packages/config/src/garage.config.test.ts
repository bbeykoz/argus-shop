import { MARKETS } from '@argus/types';
import { describe, expect, it } from 'vitest';
import { GARAGE_FORMS, GARAGE_KINDS, GARAGE_REMINDERS_OF } from './garage.config.js';
import { getMarketConfig } from './markets.js';
import { PRICE_COMPARISONS } from './price-insight.config.js';

describe('Garajım ayarları', () => {
  it('her kategori değerlenebilir; en geniş kapsamın alanları zorunludur', () => {
    for (const [key, form] of Object.entries(GARAGE_FORMS)) {
      const widest = PRICE_COMPARISONS[key]?.scopes.at(-1);
      expect(widest, key).toBeDefined();
      for (const field of [...widest!.same, ...widest!.near.map((near) => near.key)]) {
        expect(form.required, `${key} ${field}`).toContain(field);
      }
      for (const field of form.required) expect(form.fields).toContain(field);
    }
  });

  it('her markette iki türün de hatırlatması var; günler büyükten küçüğe', () => {
    for (const market of MARKETS) {
      for (const kind of GARAGE_KINDS) {
        expect(GARAGE_REMINDERS_OF[market][kind].length).toBeGreaterThan(0);
      }
      const { remindDays } = getMarketConfig(market).garage;
      expect(remindDays).toEqual(remindDays.toSorted((a, b) => b - a));
    }
  });
});
