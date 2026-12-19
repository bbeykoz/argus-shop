import type { AttributeDef } from './api/sell-types';
import { attributeIssues, attributePayload, setFormValue, visibleDefs } from './attribute-form';

const def = (key: string, type: AttributeDef['type'], extra: Partial<AttributeDef> = {}) =>
  ({
    key,
    type,
    name: key,
    unit: null,
    hint: null,
    required: false,
    dependsOn: null,
    min: null,
    max: null,
    maxLength: null,
    options: [],
    ...extra,
  }) as AttributeDef;

const DEFS = [
  def('brand', 'SELECT', { required: true }),
  def('model', 'SELECT', { dependsOn: 'brand' }),
  def('trim', 'SELECT', { dependsOn: 'model' }),
  def('km', 'NUMBER', { min: 0, max: 1_000_000 }),
  def('damage', 'BOOLEAN'),
  def('extras', 'MULTISELECT'),
  def('inspection', 'DATE'),
  def('note', 'TEXT', { maxLength: 5 }),
];

describe('attributePayload', () => {
  it('sayıyı dilin ayırıcılarıyla okur, evet/hayırı çevirir, boşları atar', () => {
    expect(
      attributePayload(
        DEFS,
        {
          brand: 'renault',
          km: '84.500',
          damage: 'false',
          extras: ['abs', 'esp'],
          inspection: '2027-01-31',
          note: '  ',
          model: '',
        },
        'tr',
      ),
    ).toEqual({
      brand: 'renault',
      km: 84500,
      damage: false,
      extras: ['abs', 'esp'],
      inspection: '2027-01-31',
    });
    expect(attributePayload(DEFS, { km: 'çok', extras: [] }, 'tr')).toEqual({ km: 'çok' });
  });
});

describe('attributeIssues', () => {
  it('zorunlu, sayı, aralık, tarih ve uzunluk sorunlarını bulur', () => {
    expect(
      attributeIssues(
        DEFS,
        { km: '2.000.000', inspection: '31.01.2027', note: 'uzun metin', extras: ['x'] },
        'tr',
      ),
    ).toEqual({ brand: 'required', km: 'range', inspection: 'date', note: 'length' });
    expect(attributeIssues(DEFS, { brand: 'x', km: 'abc' }, 'tr')).toEqual({ km: 'number' });
    expect(attributeIssues(DEFS, { brand: 'x', km: '10' }, 'tr')).toEqual({});
  });
});

describe('bağımlı alanlar', () => {
  it('üst alan değişince bağımlılar zincirle silinir; üstü seçilmeyen gizlenir', () => {
    const form = { brand: 'renault', model: 'clio', trim: 'joy', km: '5' };
    expect(setFormValue(DEFS, form, 'brand', 'fiat')).toEqual({ brand: 'fiat', km: '5' });
    expect(setFormValue(DEFS, form, 'km', '6')).toEqual({ ...form, km: '6' });
    expect(visibleDefs(DEFS, {}).map((d) => d.key)).not.toContain('model');
    expect(visibleDefs(DEFS, { brand: 'renault' }).map((d) => d.key)).toContain('model');
  });
});
