import {
  MAX_MULTISELECT,
  mergeAttributes,
  validateAttributes,
  type AttributeDef,
  type OptionRef,
} from './attribute-schema.js';

function def(key: string, overrides: Partial<AttributeDef> = {}): AttributeDef {
  return {
    id: `id-${key}`,
    categoryId: 'root',
    key,
    type: 'TEXT',
    required: false,
    filterable: false,
    dependsOn: null,
    minValue: null,
    maxValue: null,
    maxLength: null,
    sortOrder: 0,
    ...overrides,
  };
}

describe('mergeAttributes', () => {
  it('alttaki tanım üstekini ezer; sıra sortOrder sonra anahtar', () => {
    const merged = mergeAttributes([
      [def('year', { sortOrder: 0 }), def('brand', { sortOrder: 5, type: 'TEXT' })],
      [
        def('brand', { sortOrder: 1, type: 'SELECT', categoryId: 'child' }),
        def('a', { sortOrder: 1 }),
      ],
    ]);
    expect(merged.map((d) => [d.key, d.type])).toEqual([
      ['year', 'TEXT'],
      ['a', 'TEXT'],
      ['brand', 'SELECT'],
    ]);
  });
});

describe('validateAttributes', () => {
  const brand = def('brand', { type: 'SELECT', required: true });
  const model = def('model', { type: 'SELECT', dependsOn: 'brand' });
  const options = new Map<string, OptionRef[]>([
    [
      brand.id,
      [
        { id: 'o-renault', value: 'renault', parentOptionId: null },
        { id: 'o-fiat', value: 'fiat', parentOptionId: null },
      ],
    ],
    [
      model.id,
      [
        { id: 'o-clio', value: 'renault-clio', parentOptionId: 'o-renault' },
        { id: 'o-egea', value: 'fiat-egea', parentOptionId: 'o-fiat' },
      ],
    ],
    [
      'id-tags',
      [
        { id: 't1', value: 'a', parentOptionId: null },
        { id: 't2', value: 'b', parentOptionId: null },
      ],
    ],
  ]);
  const defs = [
    // Bağımlı alan listede önce gelse de üst alandan sonra denetlenir.
    model,
    brand,
    def('title', { maxLength: 5 }),
    def('note'),
    def('km', { type: 'NUMBER', minValue: 0, maxValue: 100 }),
    def('ok', { type: 'BOOLEAN' }),
    def('date', { type: 'DATE' }),
    def('tags', { type: 'MULTISELECT' }),
  ];

  it('geçerli değerleri normalleştirir', () => {
    expect(
      validateAttributes(defs, options, {
        brand: 'renault',
        model: 'renault-clio',
        title: '  abc  ',
        km: ' 42.5 ',
        ok: 'false',
        date: '2024-02-29',
        tags: ['a', 'b', 'a'],
        note: '',
      }),
    ).toEqual({
      ok: true,
      values: {
        brand: 'renault',
        model: 'renault-clio',
        title: 'abc',
        km: 42.5,
        ok: false,
        date: '2024-02-29',
        tags: ['a', 'b'],
      },
    });
    expect(validateAttributes(defs, options, { brand: 'fiat', ok: true, tags: 'b' })).toEqual({
      ok: true,
      values: { brand: 'fiat', ok: true, tags: ['b'] },
    });
  });

  it('nesne olmayan girdi reddedilir', () => {
    for (const input of [null, [], 'x', 3]) {
      expect(validateAttributes(defs, options, input)).toEqual({
        ok: false,
        issues: [{ field: 'attributes', code: 'invalid_type' }],
      });
    }
  });

  it('her hata alan adıyla ve zod koduyla bildirilir', () => {
    const result = validateAttributes(defs, options, {
      model: 'fiat-egea',
      title: 'çok uzun metin',
      note: 5,
      km: 101,
      ok: 'evet',
      date: '2023-02-30',
      tags: ['c'],
      extra: 1,
    });
    expect(result).toEqual({
      ok: false,
      issues: expect.arrayContaining([
        { field: 'attributes.extra', code: 'unrecognized_keys' },
        { field: 'attributes.brand', code: 'invalid_type' },
        { field: 'attributes.model', code: 'invalid_value' },
        { field: 'attributes.title', code: 'too_big' },
        { field: 'attributes.note', code: 'invalid_type' },
        { field: 'attributes.km', code: 'too_big' },
        { field: 'attributes.ok', code: 'invalid_type' },
        { field: 'attributes.date', code: 'invalid_format' },
        { field: 'attributes.tags', code: 'invalid_value' },
      ]),
    });
  });

  it('sayı, seçim ve çoklu seçim sınırları', () => {
    const issues = (input: Record<string, unknown>) => {
      const result = validateAttributes(defs, options, { brand: 'renault', ...input });
      return result.ok ? [] : result.issues;
    };
    expect(issues({ km: -1 })).toEqual([{ field: 'attributes.km', code: 'too_small' }]);
    expect(issues({ km: '1e3' })).toEqual([{ field: 'attributes.km', code: 'invalid_type' }]);
    expect(issues({ km: Number.NaN })).toEqual([{ field: 'attributes.km', code: 'invalid_type' }]);
    expect(issues({ km: {} })).toEqual([{ field: 'attributes.km', code: 'invalid_type' }]);
    expect(issues({ brand: 5 })).toEqual([{ field: 'attributes.brand', code: 'invalid_value' }]);
    // Üst seçim geçersizse bağımlı alan da geçersizdir.
    expect(issues({ brand: 'tesla', model: 'renault-clio' })).toEqual([
      { field: 'attributes.brand', code: 'invalid_value' },
      { field: 'attributes.model', code: 'invalid_value' },
    ]);
    const many = Array.from({ length: MAX_MULTISELECT + 1 }, (_, i) => `v${i}`);
    expect(issues({ tags: many })).toEqual([{ field: 'attributes.tags', code: 'too_big' }]);
    expect(issues({ tags: [1] })).toEqual([{ field: 'attributes.tags', code: 'invalid_value' }]);
    expect(issues({ title: 'x'.repeat(6) })).toEqual([
      { field: 'attributes.title', code: 'too_big' },
    ]);
    expect(issues({ note: 'x'.repeat(201) })).toEqual([
      { field: 'attributes.note', code: 'too_big' },
    ]);
  });

  it('seçeneği tanımlanmamış seçim alanı hiçbir değeri kabul etmez', () => {
    const lonely = def('lonely', { type: 'SELECT' });
    expect(validateAttributes([lonely], new Map(), { lonely: 'a' })).toEqual({
      ok: false,
      issues: [{ field: 'attributes.lonely', code: 'invalid_value' }],
    });
  });

  it('üç basamaklı zincir (marka → seri → model): tanım sırası ne olursa olsun', () => {
    const chain = [
      def('model', { type: 'SELECT', dependsOn: 'series' }),
      def('series', { type: 'SELECT', dependsOn: 'brand' }),
      def('brand', { type: 'SELECT' }),
    ];
    const lists = new Map<string, OptionRef[]>([
      [
        'id-brand',
        [
          { id: 'b1', value: 'bmw', parentOptionId: null },
          { id: 'b2', value: 'fiat', parentOptionId: null },
        ],
      ],
      ['id-series', [{ id: 's1', value: 'bmw-3-series', parentOptionId: 'b1' }]],
      ['id-model', [{ id: 'm1', value: 'bmw-3-series-320i', parentOptionId: 's1' }]],
    ]);
    const car = { brand: 'bmw', series: 'bmw-3-series', model: 'bmw-3-series-320i' };
    expect(validateAttributes(chain, lists, car)).toEqual({ ok: true, values: car });
    expect(validateAttributes(chain, lists, { ...car, brand: 'fiat' })).toMatchObject({
      ok: false,
      issues: [
        { field: 'attributes.series', code: 'invalid_value' },
        { field: 'attributes.model', code: 'invalid_value' },
      ],
    });
  });

  it('panelde yanlışlıkla kurulan döngü sonsuza gitmez, seçim reddedilir', () => {
    const loop = [
      def('a', { type: 'SELECT', dependsOn: 'b' }),
      def('b', { type: 'SELECT', dependsOn: 'a' }),
    ];
    const lists = new Map<string, OptionRef[]>([
      ['id-a', [{ id: 'a1', value: 'x', parentOptionId: 'b1' }]],
      ['id-b', [{ id: 'b1', value: 'y', parentOptionId: 'a1' }]],
    ]);
    expect(validateAttributes(loop, lists, { a: 'x', b: 'y' }).ok).toBe(false);
  });
});

describe('skin aşınması (ADR-0150)', () => {
  const exterior = def('skinExterior', { type: 'SELECT' });
  const wear = def('skinFloat', {
    type: 'NUMBER',
    dependsOn: 'skinExterior',
    minValue: 0,
    maxValue: 1,
  });
  const options = new Map<string, OptionRef[]>([
    [exterior.id, [{ id: 'ft', value: 'cs2-ft', parentOptionId: null }]],
  ]);
  const check = (input: Record<string, unknown>) =>
    validateAttributes([wear, exterior], options, input);

  it('değer seçilen dış görünümün aralığında olmalı', () => {
    expect(check({ skinExterior: 'cs2-ft', skinFloat: 0.1534 })).toEqual({
      ok: true,
      values: { skinExterior: 'cs2-ft', skinFloat: 0.1534 },
    });
    const wrong = {
      ok: false,
      issues: [{ field: 'attributes.skinFloat', code: 'invalid_value' }],
    };
    expect(check({ skinExterior: 'cs2-ft', skinFloat: 0.02 })).toEqual(wrong);
    expect(check({ skinFloat: 0.2 })).toEqual(wrong);
  });
});
