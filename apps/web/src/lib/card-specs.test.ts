import { describe, expect, it } from 'vitest';
import { specLine } from './card-specs';

const units = { km: 'km', area: 'm²', hours: 'saat' };

describe('specLine', () => {
  it('araç: yıl gruplanmaz, km birimiyle, yakıt etiketiyle', () => {
    const specs = [
      { key: 'year', value: 2022 },
      { key: 'km', value: 84_500 },
      { key: 'fuel', value: 'Dizel' },
    ] as const;
    expect(specLine(specs, units, 'tr')).toBe('2022 · 84.500\u00a0km · Dizel');
  });

  it('konut: oda ve alan', () => {
    const specs = [
      { key: 'rooms', value: '3+1' },
      { key: 'area', value: 152 },
    ] as const;
    expect(specLine(specs, units, 'tr')).toBe('3+1 · 152\u00a0m²');
  });

  it('bilgi yoksa satır yok (eski kayıt, başka kategori)', () => {
    expect(specLine(undefined, units, 'tr')).toBeNull();
    expect(specLine([], units, 'tr')).toBeNull();
  });
});
