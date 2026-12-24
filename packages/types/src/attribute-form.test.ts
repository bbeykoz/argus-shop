import { describe, expect, it } from 'vitest';
import {
  attributeFormValues,
  attributePayload,
  clearDependents,
  missingAttributes,
  visibleDefs,
} from './attribute-form.js';

const defs = [
  { key: 'brand', type: 'SELECT', required: true, dependsOn: null },
  { key: 'model', type: 'SELECT', required: true, dependsOn: 'brand' },
  { key: 'trim', type: 'SELECT', required: false, dependsOn: 'model' },
  { key: 'km', type: 'NUMBER', required: false, dependsOn: null },
  { key: 'damaged', type: 'BOOLEAN', required: false, dependsOn: null },
  { key: 'colors', type: 'MULTISELECT', required: true, dependsOn: null },
] as const;

const parse = (text: string) => (/^\d+$/.test(text) ? Number(text) : null);

describe('özellik formu', () => {
  it('ilandaki değerlerden forma: sayı biçimlenir, liste metne, boş değer atlanır', () => {
    expect(
      attributeFormValues(
        defs,
        { brand: 'renault', model: null, km: 120000, damaged: false, colors: ['red', 'blue'] },
        (value) => `#${value}`,
      ),
    ).toEqual({ brand: 'renault', km: '#120000', damaged: 'false', colors: ['red', 'blue'] });
  });

  it('formdan API değerlerine: boşlar gitmez, sayı ve evet/hayır dönüşür', () => {
    expect(
      attributePayload(
        defs,
        { brand: 'renault', model: ' ', km: ' 120 ', damaged: 'false', colors: [] },
        parse,
      ),
    ).toEqual({ brand: 'renault', km: 120, damaged: false });
    expect(attributePayload(defs, { km: 'çok', colors: ['red'] }, parse)).toEqual({
      km: 'çok',
      colors: ['red'],
    });
  });

  it('eksik zorunlu alanlar (yalnızca boşluk da eksik)', () => {
    expect(missingAttributes(defs, { brand: 'x', model: '  ', colors: [] })).toEqual([
      'model',
      'colors',
    ]);
  });

  it('bağımlı alanlar zincirle silinir ve üstü seçilmeden gizlenir', () => {
    expect(clearDependents(defs, { brand: 'a', model: 'b', trim: 'c', km: '5' }, 'brand')).toEqual({
      brand: 'a',
      km: '5',
    });
    expect(visibleDefs(defs, { brand: 'a' }).map((d) => d.key)).toEqual([
      'brand',
      'model',
      'km',
      'damaged',
      'colors',
    ]);
  });
});
