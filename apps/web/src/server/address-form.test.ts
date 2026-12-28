import { describe, expect, it } from 'vitest';
import { readAddress } from './address-form';

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(`address.${key}`, value);
  return data;
};

describe('readAddress', () => {
  it('seçilen türün dolu alanlarını gönderir, bütün değerleri forma geri verir', () => {
    const base = { fullName: ' Ali Veli ', phone: '0532', line: 'Sokak 5', carrier: 'econt' };
    const home = readAddress(form({ ...base, neighborhood: '' }));
    expect(home.address).toEqual({
      kind: 'ADDRESS',
      fullName: 'Ali Veli',
      phone: '0532',
      line: 'Sokak 5',
    });
    expect(home.values['address.carrier']).toBe('econt');
    expect(home.values.saveAddress).toBeUndefined();
    const remembered = form(base);
    remembered.set('saveAddress', '1');
    expect(readAddress(remembered).values.saveAddress).toBe('1');
    const point = readAddress(form({ ...base, kind: 'POINT', pointCode: '1234' }));
    expect(point.address).toEqual({
      kind: 'POINT',
      fullName: 'Ali Veli',
      phone: '0532',
      carrier: 'econt',
      pointCode: '1234',
    });
  });
});
