import { attrField, buildDocument, type DocumentSource } from './search-document.js';

const source = (overrides: Partial<DocumentSource> = {}): DocumentSource => ({
  listing: {
    id: 'l1',
    title: 'Renault Clio',
    description: 'Temiz araç',
    originalLocale: 'tr',
    categoryId: 'cars',
    attributes: {
      brand: 'renault',
      colors: ['red', 'blue', 7],
      year: 2019,
      km: 'çok',
      damage: false,
      inspection: '2027-01-31',
      note: 'Yeni lastik',
      unknown: 'x',
      empty: null,
    },
    priceMinor: 85_000_000n,
    currency: 'TRY',
    negotiable: true,
    swap: false,
    delivery: ['PICKUP'],
    safePayment: true,
    placeId: 'kadikoy',
    neighborhood: 'Moda',
    sellerId: 's1',
    publishedAt: new Date('2026-12-01T10:00:00Z'),
    updatedAt: new Date('2026-12-02T10:00:00Z'),
  },
  category: {
    path: ['vehicles', 'cars'],
    listingType: 'VEHICLE',
    names: ['Vasıta', 'Cars', 'Cars'],
  },
  attributes: [
    { key: 'brand', type: 'SELECT', labels: new Map([['renault', ['Renault']]]) },
    {
      key: 'colors',
      type: 'MULTISELECT',
      labels: new Map([['red', ['Kırmızı', 'Червен', 'Red']]]),
    },
    { key: 'year', type: 'NUMBER', labels: new Map() },
    { key: 'km', type: 'NUMBER', labels: new Map() },
    { key: 'damage', type: 'BOOLEAN', labels: new Map() },
    { key: 'inspection', type: 'DATE', labels: new Map() },
    { key: 'note', type: 'TEXT', labels: new Map() },
    { key: 'empty', type: 'SELECT', labels: new Map() },
  ],
  place: {
    path: ['istanbul', 'kadikoy'],
    names: ['İstanbul', 'İstanbul', 'Kadıköy', 'Kadikoy'],
    location: { lat: 40.99, lng: 29.03 },
  },
  sellerBusiness: false,
  photos: { count: 2, coverKey: 'public/a' },
  ...overrides,
});

describe('arama belgesi', () => {
  it('ilan numarası metin olarak; teslim süresi kodluda sıfır, elle teslimde ortanca', () => {
    const base = source();
    const doc = buildDocument(source({ listing: { ...base.listing, number: 10_000_042 } }));
    expect(doc).toMatchObject({ number: '10000042', deliverySeconds: null });
    const seconds = (deliveryTime: DocumentSource['deliveryTime']) =>
      buildDocument(source({ deliveryTime })).deliverySeconds;
    expect(seconds({ instant: true, medianSeconds: 40 })).toBe(0);
    expect(seconds({ instant: false, medianSeconds: 600 })).toBe(600);
    expect(seconds({ instant: false, medianSeconds: null })).toBeNull();
  });

  it('vitrin fotoğrafının görsel özeti; henüz yoksa ya da okunamadıysa alan da yok', () => {
    const doc = (embedding: Uint8Array | null) =>
      buildDocument(source({ photos: { count: 1, coverKey: 'k', cover: { id: 'p', embedding } } }));
    expect(doc(new Uint8Array(384).fill(255)).coverVector).toEqual(Array(384).fill(-1));
    expect(doc(null)).not.toHaveProperty('coverVector');
    expect(doc(new Uint8Array(0))).not.toHaveProperty('coverVector');
    expect(buildDocument(source())).not.toHaveProperty('coverVector');
  });

  it('fiyat düşüşünün önceki fiyatı, bitişi ve yüzdesi; düşüş yoksa boş', () => {
    const until = new Date('2026-12-30T00:00:00.000Z');
    expect(buildDocument(source({ priceDrop: { from: 100_000_000, until } }))).toMatchObject({
      dropFromMinor: 100_000_000,
      dropUntil: until.toISOString(),
      dropPercent: 15,
    });
    expect(buildDocument(source())).toMatchObject({ dropUntil: null, dropPercent: null });
  });

  it('metrekare fiyatı yalnızca satılık ve kiralık konutta, alanı ve fiyatı varsa', () => {
    const home = (key: string, area: unknown, priceMinor: bigint | null = 600_000_000n) => {
      const base = source();
      return buildDocument({
        ...base,
        category: { ...base.category, key },
        attributes: [{ key: 'area', type: 'NUMBER', labels: new Map() }],
        listing: { ...base.listing, priceMinor, attributes: { area } },
      }).areaPriceMinor;
    };
    expect(home('realEstate.housing.sale', 110)).toBe(5_454_545);
    expect(home('realEstate.housing.rent', 100, 2_500_000n)).toBe(25_000);
    expect(home('realEstate.land.sale', 110)).toBeNull();
    expect(home('realEstate.housing.sale', 0)).toBeNull();
    expect(home('realEstate.housing.sale', undefined)).toBeNull();
    expect(home('realEstate.housing.sale', 110, null)).toBeNull();
    expect(buildDocument(source()).areaPriceMinor).toBeNull();
  });

  it('alan adları tipe göre önek alır; metin alanı süzülmez', () => {
    expect(attrField('year', 'NUMBER')).toBe('n_year');
    expect(attrField('brand', 'SELECT')).toBe('k_brand');
    expect(attrField('colors', 'MULTISELECT')).toBe('k_colors');
    expect(attrField('damage', 'BOOLEAN')).toBe('b_damage');
    expect(attrField('inspection', 'DATE')).toBe('d_inspection');
    expect(attrField('note', 'TEXT')).toBeNull();
  });

  it('şemadaki değerler tipine göre; seçenek etiketleri ve metin aranabilir', () => {
    const doc = buildDocument(source());
    expect(doc.attrs).toEqual({
      k_brand: 'renault',
      k_colors: ['red', 'blue'],
      n_year: 2019,
      b_damage: false,
      d_inspection: '2027-01-31',
    });
    // Etiketi olmayan değer kendisiyle; tekrarlar ve boşlar atlanır.
    expect(doc.attributeText).toEqual([
      'Renault',
      'Kırmızı',
      'Червен',
      'Red',
      'blue',
      'Yeni lastik',
    ]);
    expect(doc.categoryText).toEqual(['Vasıta', 'Cars']);
    expect(doc.placeText).toEqual(['İstanbul', 'Kadıköy', 'Kadikoy', 'Moda']);
    expect(doc).toMatchObject({
      priceMinor: 85_000_000,
      location: { lat: 40.99, lon: 29.03 },
      placePath: ['istanbul', 'kadikoy'],
      photoCount: 2,
      coverKey: 'public/a',
      publishedAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-02T10:00:00.000Z',
    });
  });

  it('seçenekli üründe bütün bedenlerle bulunur; tükenen bedenle bulunmaz (ADR-0138)', () => {
    const doc = buildDocument(source({ variants: { brand: ['renault', 'dacia'] } }));
    expect(doc.attrs.k_brand).toEqual(['renault', 'dacia']);
    expect(buildDocument(source({ variants: { brand: [] } })).attrs.k_brand).toBeUndefined();
  });

  it('satır önizlemesi için en fazla 5 fotoğraf anahtarı, sıra korunur', () => {
    const keys = ['p/1', 'p/2', 'p/3', 'p/4', 'p/5', 'p/6', 'p/7'];
    const doc = buildDocument({ ...source(), photos: { count: 7, coverKey: 'p/1', keys } });
    expect(doc.photoKeys).toEqual(['p/1', 'p/2', 'p/3', 'p/4', 'p/5']);
    // Eski kaynak (anahtarsız): kapak tek başına.
    expect(buildDocument(source()).photoKeys).toEqual(['public/a']);
    expect(buildDocument({ ...source(), photos: { count: 0, coverKey: null } }).photoKeys).toEqual(
      [],
    );
  });

  it('boya/değişen özeti: belirtilmiş parça, değişen ve boyalı', () => {
    const doc = (attributes: Record<string, unknown>) =>
      buildDocument(source({ listing: { ...source().listing, attributes } }));
    expect(doc({})).toMatchObject({ bodyKnown: false, bodyReplaced: false, bodyPainted: false });
    expect(doc({ bodyHood: 'original', bodyRoof: 'original' })).toMatchObject({
      bodyKnown: true,
      bodyReplaced: false,
      bodyPainted: false,
    });
    expect(doc({ bodyHood: 'localPaint' })).toMatchObject({
      bodyKnown: true,
      bodyReplaced: false,
      bodyPainted: true,
    });
    expect(doc({ bodyTrunk: 'replaced', bodyHood: 'bozuk' })).toMatchObject({
      bodyKnown: true,
      bodyReplaced: true,
      bodyPainted: true,
    });
    // Tanınmayan değer parça bilgisi sayılmaz.
    expect(doc({ bodyHood: 'bozuk' })).toMatchObject({ bodyKnown: false });
  });

  it('kart markası: metin alanı olduğu gibi, seçimde etiket; yoksa null', () => {
    // Seçim: etiket (Renault).
    expect(buildDocument(source()).brand).toBe('Renault');
    const fashion = (brand: unknown, type: 'TEXT' | 'SELECT' = 'TEXT') =>
      buildDocument(
        source({
          listing: { ...source().listing, attributes: { brand } },
          attributes: [{ key: 'brand', type, labels: new Map() }],
        }),
      ).brand;
    expect(fashion('  Mango ')).toBe('Mango');
    expect(fashion('')).toBeNull();
    expect(fashion(7)).toBeNull();
    expect(buildDocument(source({ attributes: [] })).brand).toBeNull();
  });

  it('kargo bedava: satıcı öder ve kargoyla teslim var', () => {
    const doc = (delivery: string[], shippingPayer?: 'BUYER' | 'SELLER') =>
      buildDocument(source({ listing: { ...source().listing, delivery, shippingPayer } }))
        .freeShipping;
    expect(doc(['SHIPPING'], 'SELLER')).toBe(true);
    expect(doc(['SHIPPING'], 'BUYER')).toBe(false);
    expect(doc(['PICKUP'], 'SELLER')).toBe(false);
    expect(doc(['SHIPPING'])).toBe(false);
  });

  it('favori sayısı: verilmezse 0, negatif değer 0', () => {
    expect(buildDocument(source()).favoriteCount).toBe(0);
    expect(buildDocument({ ...source(), favoriteCount: 3 }).favoriteCount).toBe(3);
    expect(buildDocument({ ...source(), favoriteCount: -2 }).favoriteCount).toBe(0);
  });

  it('tipi uymayan değerler yazılmaz; yer ve fiyat olmayabilir', () => {
    const base = source();
    const doc = buildDocument({
      ...base,
      listing: {
        ...base.listing,
        attributes: {
          brand: 5,
          colors: [],
          year: Number.NaN,
          damage: 'evet',
          inspection: 3,
          note: 4,
        },
        priceMinor: null,
        publishedAt: null,
        neighborhood: null,
      },
      place: null,
    });
    expect(doc.attrs).toEqual({});
    expect(doc.attributeText).toEqual([]);
    expect(doc).toMatchObject({ priceMinor: null, location: null, placePath: [], placeText: [] });
    expect(doc.publishedAt).toBeNull();
    expect(
      buildDocument({ ...base, listing: { ...base.listing, attributes: null } }).attrs,
    ).toEqual({});
    expect(
      buildDocument({ ...base, place: { path: ['x'], names: ['X'], location: null } }).location,
    ).toBeNull();
  });
});
