import {
  titleWithVariant,
  variantIssues,
  variantLabel,
  variantsView,
  type VariantAxisView,
} from './variant-rules.js';

const RULES = { max: 1000, maxQuantityPerOrder: 10, maxVariants: 4, lowAt: 5 };
const LIMITS = { maxVariants: 4, maxStock: 1000 };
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
const row = (id: string, size: string, color: string, stock: number) => ({
  id,
  size,
  color,
  stock,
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
      { id: '1', size: 'l', color: '', max: 10, left: null },
      { id: '2', size: 's', color: '', max: 2, left: 2 },
    ]);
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
