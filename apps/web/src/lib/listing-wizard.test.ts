import { describe, expect, it } from 'vitest';
import { isUuid } from './listing-api';
import {
  attributeFormValues,
  attributePayload,
  clearDependents,
  missingAttributes,
  nextStep,
  parseStep,
  previousStep,
  stepForField,
  wizardSteps,
} from './listing-wizard';

const defs = [
  { key: 'brand', type: 'SELECT', required: true, dependsOn: null },
  { key: 'model', type: 'SELECT', required: true, dependsOn: 'brand' },
  { key: 'trim', type: 'SELECT', required: false, dependsOn: 'model' },
  { key: 'km', type: 'NUMBER', required: false, dependsOn: null },
  { key: 'damaged', type: 'BOOLEAN', required: false, dependsOn: null },
  { key: 'colors', type: 'MULTISELECT', required: true, dependsOn: null },
  { key: 'note', type: 'TEXT', required: false, dependsOn: null },
] as const;

describe('sihirbaz adımları', () => {
  it('dijital üründe konum adımı yok', () => {
    expect(wizardSteps('VEHICLE')).toContain('location');
    expect(wizardSteps('DIGITAL')).not.toContain('location');
    const steps = wizardSteps('DIGITAL');
    expect(parseStep('photos', steps)).toBe('photos');
    expect(parseStep('location', steps)).toBe('details');
    expect(parseStep(undefined, steps)).toBe('details');
    expect(nextStep('photos', steps)).toBe('price');
    expect(nextStep('price', steps)).toBe('delivery');
    expect(nextStep('preview', steps)).toBe('preview');
    expect(previousStep('details', steps)).toBe('category');
    expect(previousStep('category', steps)).toBeNull();
  });

  it('hata alanının adımı', () => {
    expect(stepForField('categoryId')).toBe('category');
    expect(stepForField('attributes.km')).toBe('details');
    expect(stepForField('title')).toBe('details');
    expect(stepForField('photos')).toBe('photos');
    expect(stepForField('priceMinor')).toBe('price');
    expect(stepForField('placeId')).toBe('location');
    expect(stepForField('safePayment')).toBe('delivery');
  });

  it('kimlik denetimi', () => {
    expect(isUuid('0193a5b2-7c1e-7f00-8a00-000000000001')).toBe(true);
    expect(isUuid('../x')).toBe(false);
    expect(isUuid(5)).toBe(false);
  });
});

describe('alan değerleri', () => {
  it('ilandan forma ve formdan API değerlerine', () => {
    const form = attributeFormValues(
      defs,
      { brand: 'renault', km: 120000, damaged: false, colors: ['red', 'blue'], note: null },
      'tr',
    );
    expect(form).toEqual({
      brand: 'renault',
      km: '120000',
      damaged: 'false',
      colors: ['red', 'blue'],
    });
    expect(
      attributePayload(defs, { ...form, km: ' 12,5 ', note: '  ', model: '', trim: 'x' }, 'tr'),
    ).toEqual({
      brand: 'renault',
      km: 12.5,
      damaged: false,
      colors: ['red', 'blue'],
      trim: 'x',
    });
    // Sayı olmayan metin olduğu gibi gider (API alan hatası döner); boş liste gitmez.
    expect(attributePayload(defs, { km: 'çok', colors: [], damaged: 'true' }, 'tr')).toEqual({
      km: 'çok',
      damaged: true,
    });
    // Binlik ayırıcı arayüz diline göre: Türkçede `84.500` = 84500, İngilizcede 84,5.
    expect(attributePayload(defs, { km: '84.500' }, 'tr')).toEqual({ km: 84_500 });
    expect(attributePayload(defs, { km: '84 500' }, 'bg')).toEqual({ km: 84_500 });
    expect(attributePayload(defs, { km: '84.5' }, 'en')).toEqual({ km: 84.5 });
    // Ondalıklı değer forma dilin ayırıcısıyla döner, yeniden okununca aynı sayı olur.
    const decimal = attributeFormValues(defs, { km: 1.234 }, 'tr');
    expect(decimal).toEqual({ km: '1,234' });
    expect(attributePayload(defs, decimal, 'tr')).toEqual({ km: 1.234 });
  });

  it('eksik zorunlu alanlar ve bağımlı alanların temizlenmesi', () => {
    expect(missingAttributes(defs, { brand: 'renault', colors: [] })).toEqual(['model', 'colors']);
    expect(missingAttributes(defs, { brand: 'x', model: 'y', colors: ['red'] })).toEqual([]);
    expect(
      clearDependents(defs, { brand: 'renault', model: 'clio', trim: 'rs', km: '5' }, 'brand'),
    ).toEqual({ brand: 'renault', km: '5' });
  });
});
