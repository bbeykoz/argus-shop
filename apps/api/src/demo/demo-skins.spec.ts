import { wearFits } from '@argus/config';
import { demoSkin } from './demo-skins.js';

describe('örnek skinler', () => {
  it('dört item ilanından biri skindir; değer dış görünüme uyar', () => {
    const skins = Array.from({ length: 40 }, (_, n) => demoSkin('digital.items', n));
    expect(skins.filter(Boolean)).toHaveLength(10);
    for (const skin of skins.flatMap((s) => s ?? [])) {
      const { skinExterior, skinFloat } = skin.attributes;
      expect(wearFits(skinExterior, skinFloat as number), skin.title).toBe(true);
    }
    expect(demoSkin('digital.items', 1)?.title).toBe('AK-47 | Redline (FT)');
    expect(demoSkin('digital.epin', 1)).toBeNull();
  });
});
