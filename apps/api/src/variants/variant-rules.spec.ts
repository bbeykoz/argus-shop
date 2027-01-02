import {
  titleWithVariant,
  variantIssues,
  variantLabel,
  variantPrice,
  variantsView,
  type VariantAxisView,
} from './variant-rules.js';

const RULES = { max: 1000, maxQuantityPerOrder: 10, maxVariants: 4, lowAt: 5 };
const LIMITS = { maxVariants: 4, maxStock: 1000, maxExtraMinor: 5_000 };
const axes: VariantAxisView[] = [
  {
    key: 'size',
    name: 'Beden',
    options: ['s', 'm', 'l'].map((value) => ({ value, label: value.toUpperCase() })),
  },
  {
    key: 'color',
    name: 'Renk',
    options: [
      { value: 'black', label: 'Siyah' },
      { value: 'white', label: 'Beyaz' },
    ],
  },
];
const row = (id: string, size: string, color: string, stock: number, extraMinor = 0n) => ({
  id,
  size,
  color,
  stock,
  extraMinor,
});

describe('variantLabel ve titleWithVariant', () => {
  const label = (axis: string, value: string) =>
    axes.find((a) => a.key === axis)!.options.find((o) => o.value === value)!.label;

  it('beden önce, kullanılmayan eksen yazılmaz', () => {
    expect(variantLabel({ size: 'm', color: 'black' }, label)).toBe('M, Siyah');
    expect(variantLabel({ size: '', color: 'white' }, label)).toBe('Beyaz');
  });

  it('başlığa eklenir, sütun sınırını aşmaz', () => {
    expect(titleWithVariant('Tişört', 'M, Siyah')).toBe('Tişört (M, Siyah)');
    expect(titleWithVariant('Tişört', '')).toBe('Tişört');
    expect(titleWithVariant('a'.repeat(100), 'b'.repeat(300))).toHaveLength(300);
  });
});

describe('variantsView', () => {
  it('yalnızca geçen değerler, kategorideki sırayla; bol stoğun sayısı verilmez', () => {
    const view = variantsView([row('1', 'l', '', 40), row('2', 's', '', 2)], axes, RULES);
    expect(view.axes).toEqual([
      {
        key: 'size',
        name: 'Beden',
        options: [
          { value: 's', label: 'S' },
          { value: 'l', label: 'L' },
        ],
      },
    ]);
    expect(view.items).toEqual([
      { id: '1', size: 'l', color: '', price: null, max: 10, left: null },
      { id: '2', size: 's', color: '', price: null, max: 2, left: 2 },
    ]);
  });

  it('fiyat ilanınkine farkı ekler; rengin fotoğrafı yalnızca satılan renkte gelir', () => {
    expect(variantPrice(10_000n, null)).toBe(10_000n);
    expect(variantPrice(10_000n, { extraMinor: 500n })).toBe(10_500n);
    const view = variantsView(
      [row('1', 's', 'black', 1), row('2', 'l', 'black', 1, 500n)],
      axes,
      RULES,
      { amountMinor: 10_000n, currency: 'TRY' },
      new Map([
        ['black', { id: 'p1', thumb: 'siyah.webp' }],
        ['white', { id: 'p2', thumb: 'beyaz.webp' }],
      ]),
    );
    expect(view.items.map(({ price }) => price)).toEqual([
      { amountMinor: 10_000, currency: 'TRY' },
      { amountMinor: 10_500, currency: 'TRY' },
    ]);
    expect(view.photos).toEqual({ black: { id: 'p1', thumb: 'siyah.webp' } });
  });

  it('kategoriden kalkan seçenek değeriyle görünür', () => {
    const [axis] = variantsView([row('1', 'xxs', '', 1)], axes, RULES).axes;
    expect(axis!.options).toEqual([{ value: 'xxs', label: 'xxs' }]);
  });
});

describe('variantIssues', () => {
  it('geçerli liste sorunsuz', () => {
    expect(
      variantIssues(
        [
          { size: 's', color: 'black', stock: 1 },
          { size: 's', color: 'white', stock: 0 },
        ],
        axes,
        LIMITS,
      ),
    ).toEqual([]);
  });

  it('bilinmeyen değer, boş seçenek, yinelenen ve farklı eksenli satır', () => {
    const issues = variantIssues(
      [{ size: 's', stock: 1 }, { size: 'xl', stock: 1 }, { stock: 1 }, { size: 's', stock: 2 }],
      axes,
      LIMITS,
    );
    expect(issues).toEqual([
      { field: 'items.1.size', code: 'invalid_value' },
      { field: 'items.2', code: 'invalid_type' },
      { field: 'items.3', code: 'invalid_value' },
    ]);
    expect(
      variantIssues(
        [
          { size: 's', stock: 1 },
          { color: 'black', stock: 1 },
        ],
        axes,
        LIMITS,
      ),
    ).toEqual([{ field: 'items.1', code: 'invalid_value' }]);
  });

  it('fiyat farkı sınırı aşamaz ve en az bir seçenek farksızdır', () => {
    const of = (...extras: (number | undefined)[]) =>
      variantIssues(
        extras.map((extraMinor, i) => ({ size: ['s', 'm', 'l'][i]!, stock: 1, extraMinor })),
        axes,
        LIMITS,
      );
    expect(of(undefined, 0, 5_000)).toEqual([]);
    expect(of(0, 5_001)).toEqual([{ field: 'items.1.extraMinor', code: 'too_big' }]);
    expect(of(100, 200)).toEqual([{ field: 'items', code: 'invalid_value' }]);
  });

  it('seçenek sayısı ve toplam stok sınırı', () => {
    const many = Array.from({ length: 5 }, () => ({ size: 's', stock: 1 }));
    expect(variantIssues(many, axes, LIMITS)).toEqual([{ field: 'items', code: 'too_big' }]);
    expect(
      variantIssues(
        [
          { size: 's', stock: 600 },
          { size: 'm', stock: 600 },
        ],
        axes,
        LIMITS,
      ),
    ).toEqual([{ field: 'items', code: 'too_big' }]);
    expect(variantIssues([{ size: 's', stock: 1001 }], axes, LIMITS)).toEqual([
      { field: 'items.0.stock', code: 'too_big' },
    ]);
  });
});
