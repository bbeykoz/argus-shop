import { seededCatalog } from '../../test/catalog-helpers.js';
import type { Database } from '../infra/database-router.js';
import type { PlaceRow } from '../places/places.service.js';
import { benchPlaces, loadBenchCorpus, type BenchCorpus } from './bench-corpus.js';
import { benchId, createGenerator, seededRandom } from './bench-generator.js';
import { percentile, summarize, TR_BENCH_QUERIES } from './bench-queries.js';
import {
  assertBenchDatabase,
  benchEmail,
  benchUserId,
  DEFAULT_PLAN,
  relationsFor,
} from './load-seed.js';
import { BENCH_PREFIX, resultTable } from './search-bench.js';

const place = (id: string, parentId: string | null, lat: number | null = null): PlaceRow =>
  ({
    id,
    code: id,
    parentId,
    level: parentId ? 2 : 1,
    name: `Ad ${id}`,
    nameLatin: `Ad ${id}`,
    lat,
    lng: lat,
  }) as PlaceRow;

const corpus: BenchCorpus = {
  categories: [
    {
      id: 'c-cars',
      key: 'vehicles.cars',
      chain: ['c-vehicles', 'c-cars'],
      listingType: 'VEHICLE',
      names: ['Vasıta', 'Otomobil', 'Cars'],
      ownNames: ['Otomobil', 'Cars'],
      attributes: [
        {
          id: 'a1',
          key: 'year',
          type: 'NUMBER',
          min: 1950,
          max: 2027,
          dependsOn: null,
          options: [],
        },
        {
          id: 'a2',
          key: 'brand',
          type: 'SELECT',
          min: null,
          max: null,
          dependsOn: null,
          options: [{ id: 'o-renault', value: 'renault', parentId: null, labels: ['Renault'] }],
        },
        {
          id: 'a3',
          key: 'series',
          type: 'SELECT',
          min: null,
          max: null,
          dependsOn: 'brand',
          options: [
            { id: 'o-clio', value: 'renault-clio', parentId: 'o-renault', labels: ['Clio'] },
            { id: 'o-golf', value: 'volkswagen-golf', parentId: 'o-vw', labels: ['Golf'] },
          ],
        },
        {
          id: 'a4',
          key: 'damage',
          type: 'BOOLEAN',
          min: null,
          max: null,
          dependsOn: null,
          options: [],
        },
      ],
    },
  ],
  places: benchPlaces([place('p1', null, 41), place('p2', 'p1'), place('p3', 'p1')]),
};

describe('benchPlaces', () => {
  it('yalnızca en alt birimler, kökten zincir ve en yakın konum', () => {
    expect(corpus.places).toEqual([
      {
        id: 'p2',
        path: ['p1', 'p2'],
        names: ['Ad p1', 'Ad p1', 'Ad p2', 'Ad p2'],
        location: { lat: 41, lng: 41 },
      },
      {
        id: 'p3',
        path: ['p1', 'p3'],
        names: ['Ad p1', 'Ad p1', 'Ad p3', 'Ad p3'],
        location: { lat: 41, lng: 41 },
      },
    ]);
  });
});

describe('createGenerator', () => {
  const options = { seed: 7, now: new Date('2026-12-08T00:00:00Z'), days: 90 };

  it('aynı tohum aynı belgeleri üretir; şemaya uygun alanlar', () => {
    const a = createGenerator(corpus, 'TR', 'TRY', options);
    const b = createGenerator(corpus, 'TR', 'TRY', options);
    for (let n = 0; n < 50; n += 1) {
      const doc = a.next(n);
      expect(b.next(n)).toEqual(doc);
      expect(doc.id).toBe(benchId(n));
      expect(doc.attrs.k_brand).toBe('renault');
      // Bağımlı alan yalnızca seçilen markanın modellerinden.
      expect(doc.attrs.k_series).toBe('renault-clio');
      expect(doc.attrs.n_year).toBeGreaterThanOrEqual(1950);
      expect(doc.attrs.n_year).toBeLessThanOrEqual(2027);
      expect(typeof doc.attrs.b_damage).toBe('boolean');
      expect(doc.title).toMatch(/^Renault Clio Otomobil /);
      expect(doc.attributeText).toEqual(expect.arrayContaining(['Renault', 'Clio']));
      expect(doc.categoryPath).toEqual(['c-vehicles', 'c-cars']);
      expect(['p2', 'p3']).toContain(doc.placeId);
      expect(doc.currency).toBe('TRY');
      const age = options.now.getTime() - Date.parse(doc.publishedAt!);
      expect(age).toBeGreaterThanOrEqual(0);
      expect(age).toBeLessThanOrEqual(90 * 86_400_000);
    }
  });

  it('ilan satırı belgeyle aynı çekiliş; satıcılar verilen listeden', () => {
    const sellers = ['s-1', 's-2'];
    const a = createGenerator(corpus, 'TR', 'TRY', { ...options, sellers });
    const b = createGenerator(corpus, 'TR', 'TRY', { ...options, sellers });
    for (let n = 0; n < 20; n += 1) {
      const listing = a.listing(n);
      const doc = b.next(n);
      expect(listing.id).toBe(doc.id);
      expect(listing.title).toBe(doc.title);
      expect(sellers).toContain(listing.sellerId);
      expect(doc.sellerId).toBe(listing.sellerId);
    }
  });

  it('emlakta alan gerçekçi, fiyat alana ve işleme göre', () => {
    const category = (key: string) => ({
      ...corpus.categories[0]!,
      id: key,
      key,
      attributes: [
        {
          id: 'a',
          key: 'area',
          type: 'NUMBER' as const,
          min: 1,
          max: 1_000_000,
          dependsOn: null,
          options: [],
        },
      ],
    });
    const perArea = (key: string) => {
      const generator = createGenerator(
        { ...corpus, categories: [category(key)] },
        'TR',
        'TRY',
        options,
      );
      return Array.from({ length: 200 }, (_, n) => {
        const { attributes, priceMinor } = generator.listing(n);
        const area = (attributes as { area: number }).area;
        expect(area).toBeGreaterThanOrEqual(30);
        expect(area).toBeLessThanOrEqual(5_000);
        return Number(priceMinor) / 100 / area;
      });
    };
    const sale = perArea('realEstate.housing.sale');
    const rent = perArea('realEstate.housing.rent');
    expect(Math.min(...sale)).toBeGreaterThan(Math.max(...rent));
    expect(Math.max(...sale)).toBeLessThanOrEqual(100_000);
  });

  it('dijital ilan: oyun başlıkta, çok aranan oyunlar ağırlıkta, fiyat 10 ile 5.000 arası', () => {
    const games = Array.from({ length: 40 }, (_, i) => ({
      id: `g${i}`,
      value: `oyun-${i}`,
      parentId: null,
      labels: [`Oyun ${i}`],
    }));
    const generator = createGenerator(
      {
        ...corpus,
        categories: [
          {
            ...corpus.categories[0]!,
            id: 'digital.epin',
            key: 'digital.epin',
            ownNames: ['E-pin'],
            attributes: [
              {
                id: 'g',
                key: 'game',
                type: 'SELECT' as const,
                min: null,
                max: null,
                dependsOn: null,
                options: games,
              },
            ],
          },
        ],
      },
      'TR',
      'TRY',
      options,
    );
    let popular = 0;
    for (let n = 0; n < 400; n += 1) {
      const { attributes, priceMinor, title } = generator.listing(n);
      const index = Number((attributes as { game: string }).game.slice('oyun-'.length));
      expect(title.startsWith(`Oyun ${index} E-pin `)).toBe(true);
      const price = Number(priceMinor) / 100;
      expect(price).toBeGreaterThanOrEqual(10);
      expect(price).toBeLessThanOrEqual(5_000);
      if (index < 12) popular += 1;
    }
    // Eşit dağılımda 120 olurdu.
    expect(popular).toBeGreaterThan(240);
    expect(popular).toBeLessThan(400);
  });

  it('katalog veya adres yoksa hata', () => {
    expect(() => createGenerator({ categories: [], places: [] }, 'BG', 'EUR', options)).toThrow(
      'BG: katalog veya adres verisi yok',
    );
  });

  it('seededRandom [0, 1) aralığında ve tekrarlanabilir', () => {
    const r = seededRandom(1);
    const values = Array.from({ length: 1000 }, r);
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(seededRandom(1)()).toBe(values[0]);
  });
});

describe('ölçüm yardımcıları', () => {
  it('yüzdelik en yakın sıra yöntemiyle', () => {
    const sorted = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(sorted, 50)).toBe(50);
    expect(percentile(sorted, 95)).toBe(95);
    expect(percentile(sorted, 100)).toBe(100);
    expect(percentile([], 95)).toBeNaN();
    expect(summarize([3, 1, 2])).toEqual({ count: 3, p50: 2, p95: 3, p99: 3, max: 3 });
  });

  it('sonuç tablosu Markdown', () => {
    const latency = { count: 2, p50: 10, p95: 20.25, p99: 30, max: 31 };
    expect(resultTable([{ name: 'a', latency, total: 5 }], latency)).toBe(
      [
        '| Sorgu | Sonuç | p50 (ms) | p95 (ms) | p99 (ms) |',
        '| --- | ---: | ---: | ---: | ---: |',
        '| a | 5 | 10.0 | 20.3 | 30.0 |',
        '| **Tümü** | | **10.0** | **20.3** | **30.0** |',
      ].join('\n'),
    );
  });

  it('sorgu adları tekil; ölçüm öneki canlı dizinle çakışmaz', () => {
    const names = TR_BENCH_QUERIES.map((q) => q.name);
    expect(new Set(names).size).toBe(names.length);
    expect(`${BENCH_PREFIX}-listings-tr-1`.startsWith('argus-listings-tr-')).toBe(false);
  });
});

describe('loadBenchCorpus', () => {
  it('görünür yaprak kategoriler, kalıtılan alanlar ve seçenek etiketleri', async () => {
    const { dbs } = await seededCatalog();
    // Markette kapatılmış kategori ölçüme girmez.
    await dbs.TR.category.updateMany({
      where: { key: 'digital.gameAccount' },
      data: { enabled: false },
    });
    const loaded = await loadBenchCorpus(
      dbs.TR as unknown as Database,
      { list: async () => [place('p1', null, 41), place('p2', 'p1')] },
      'TR',
    );
    const cars = loaded.categories.find((c) => c.key === 'vehicles.cars')!;
    expect(cars.chain).toHaveLength(2);
    expect(cars.ownNames).toEqual(expect.arrayContaining(['Otomobil', 'Автомобили', 'Cars']));
    expect(cars.attributes.map((a) => a.key)).toEqual(
      expect.arrayContaining(['year', 'km', 'brand', 'series', 'model']),
    );
    const series = cars.attributes.find((a) => a.key === 'series')!;
    expect(series.dependsOn).toBe('brand');
    expect(series.options.find((o) => o.value === 'renault-clio')?.labels).toContain('Clio');
    // Ortak liste: SUV'nin serileri otomobilinkilerdir.
    const suv = loaded.categories.find((c) => c.key === 'vehicles.suv')!;
    expect(suv.attributes.find((a) => a.key === 'series')!.options).toEqual(series.options);
    // Ara kategori ve TR'de kapalı kategori yok.
    expect(loaded.categories.find((c) => c.key === 'vehicles')).toBeUndefined();
    expect(loaded.categories.find((c) => c.key === 'digital.gameAccount')).toBeUndefined();
    expect(loaded.places.map((p) => p.id)).toEqual(['p2']);
  });
});

describe('yük testi tohumu', () => {
  it('yalnızca adında bench geçen veritabanı', () => {
    expect(assertBenchDatabase('postgresql://u:p@db:5432/argus_bench_tr')).toBe('argus_bench_tr');
    expect(() => assertBenchDatabase('postgresql://u:p@db:5432/argus_tr')).toThrow(
      'Veritabanı adı "bench" içermeli',
    );
  });

  it('k6 ile aynı e-posta kuralı ve kimlik bloğu', () => {
    expect(benchEmail('BG', 7)).toBe('load-bg-7@bench.argus.test');
    expect(benchUserId(0)).toBe(benchId(10_000_000));
  });

  it('sohbetler tekil ilanda, kendi ilanında değil; iletiler sırayla', () => {
    const plan = { ...DEFAULT_PLAN, listings: 12, conversationsPerUser: 10 };
    // Çift sıralı ilanlar alıcının kendisine ait: atlanmalı.
    const seller = (n: number) => (n % 2 === 0 ? benchUserId(3) : benchUserId(99));
    const now = new Date('2026-12-20T00:00:00Z');
    const { conversations, messages } = relationsFor(plan, seller, 3, now, () => 0);
    expect(conversations).toHaveLength(6);
    expect(new Set(conversations.map((c) => c.listingId)).size).toBe(6);
    expect(conversations.every((c) => c.sellerId === benchUserId(99))).toBe(true);
    expect(conversations.every((c) => c.buyerId === benchUserId(3))).toBe(true);
    expect(messages).toHaveLength(6 * plan.messagesPerConversation);
    const first = messages.filter((m) => m.conversationId === conversations[0]!.id);
    expect(first.map((m) => m.side)).toEqual([
      'BUYER',
      'SELLER',
      'BUYER',
      'SELLER',
      'BUYER',
      'SELLER',
    ]);
    expect(conversations[0]!.lastMessageAt).toEqual(first.at(-1)!.createdAt);
  });

  it('uygun ilan kalmazsa sohbet açılmaz', () => {
    const plan = { ...DEFAULT_PLAN, listings: 3 };
    const now = new Date('2026-12-20T00:00:00Z');
    const result = relationsFor(
      plan,
      () => benchUserId(1),
      1,
      now,
      () => 0.5,
    );
    expect(result).toEqual({ conversations: [], messages: [] });
  });
});
