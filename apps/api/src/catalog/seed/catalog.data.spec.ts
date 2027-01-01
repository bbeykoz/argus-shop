import {
  BODY_PARTS,
  BODY_STATES,
  DEPARTMENTS,
  OUTFITS,
  OUTFIT_STYLES,
  hasBodyParts,
  HOME_TOPICS,
  resolveDepartments,
  SEARCH_START_TOPICS,
  STORE_ONLY_CATEGORIES,
} from '@argus/config';
import { describe, expect, it } from 'vitest';
import { CATALOG, type SeedCategory } from './catalog.data.js';
import { STORE_ADDITIONS } from './catalog.store-data.js';

function find(categories: readonly SeedCategory[], key: string): SeedCategory | undefined {
  for (const category of categories) {
    if (category.key === key) return category;
    const child = find(category.children ?? [], key);
    if (child) return child;
  }
  return undefined;
}

describe('otomobil tohumu (giydirme b2)', () => {
  const cars = find(CATALOG, 'vehicles.cars')!;

  it('her boya/değişen parçası zorunsuz SELECT, seçenekleri parça durumları', () => {
    for (const { key } of BODY_PARTS) {
      const attribute = cars.attributes?.find((a) => a.key === key);
      expect(attribute, key).toBeDefined();
      expect(attribute!.type).toBe('SELECT');
      expect(attribute!.required ?? false).toBe(false);
      expect(attribute!.options?.map((o) => o.value)).toEqual([...BODY_STATES]);
    }
  });

  it('donanım çoklu seçim, en az 12 seçenek', () => {
    const equipment = cars.attributes?.find((a) => a.key === 'equipment');
    expect(equipment?.type).toBe('MULTISELECT');
    expect(equipment!.options!.length).toBeGreaterThanOrEqual(12);
  });
});

describe('araç kataloğu (giydirme b3)', () => {
  const cars = find(CATALOG, 'vehicles.cars')!;
  const attribute = (category: SeedCategory, key: string) =>
    category.attributes?.find((a) => a.key === key);
  const options = (key: string) => attribute(cars, key)!.options!;

  it('marka → seri → model zinciri: seri zorunlu, model isteğe bağlı', () => {
    expect(attribute(cars, 'series')).toMatchObject({
      dependsOn: 'brand',
      required: true,
      filterable: true,
      name: { tr: 'Seri', bg: 'Серия', en: 'Series' },
    });
    expect(attribute(cars, 'model')).toMatchObject({ dependsOn: 'series', filterable: true });
    expect(attribute(cars, 'model')!.required ?? false).toBe(false);
  });

  it('en az 200 marka, 3.000 seri, 6.000 model; değerler tekil ve adrese uygun', () => {
    expect(options('brand').length).toBeGreaterThanOrEqual(200);
    expect(options('series').length).toBeGreaterThanOrEqual(3000);
    expect(options('model').length).toBeGreaterThanOrEqual(6000);
    for (const key of ['brand', 'series', 'model']) {
      const values = options(key).map((o) => o.value);
      expect(new Set(values).size, key).toBe(values.length);
      expect(values.filter((v) => !/^[a-z0-9][a-z0-9-]{0,99}$/.test(v))).toEqual([]);
    }
  });

  it('her değer üstünün değeriyle başlar, üstü listede vardır (adres parçası buna dayanır)', () => {
    for (const [key, parentKey] of [
      ['series', 'brand'],
      ['model', 'series'],
    ] as const) {
      const parents = new Set(options(parentKey).map((o) => o.value));
      const wrong = options(key).filter(
        (o) => !o.parent || !parents.has(o.parent) || !o.value.startsWith(`${o.parent}-`),
      );
      expect(wrong.map((o) => o.value)).toEqual([]);
    }
  });

  it('eski 21 değer seri olarak durur; ilanlar ve adresler geçerli kalır', () => {
    const series = new Set(options('series').map((o) => o.value));
    const old = {
      renault: ['clio', 'megane', 'captur'],
      fiat: ['egea', 'doblo', 'punto'],
      volkswagen: ['golf', 'passat', 'polo'],
      toyota: ['corolla', 'yaris', 'c-hr'],
      ford: ['focus', 'fiesta', 'kuga'],
      dacia: ['duster', 'sandero', 'logan'],
      bmw: ['3-series', '5-series', 'x3'],
    };
    for (const [brand, values] of Object.entries(old)) {
      for (const value of values) expect(series.has(`${brand}-${value}`), value).toBe(true);
    }
  });

  it('listede olmayan araç için "Diğer": markada, her markanın serisinde, modeli olan seride', () => {
    expect(options('brand').at(-1)).toMatchObject({ value: 'other', label: { tr: 'Diğer' } });
    const series = new Set(options('series').map((o) => o.value));
    for (const brand of options('brand')) {
      expect(series.has(`${brand.value}-other`), brand.value).toBe(true);
    }
    const last = new Map(options('model').map((o) => [o.parent!, o.value]));
    expect(last.size).toBeGreaterThan(1000);
    for (const [parent, value] of last) expect(value).toBe(`${parent}-other`);
  });

  it('Türkiye pazarındaki motor adları ve küçük markalar listede', () => {
    const labels = (series: string) =>
      options('model')
        .filter((o) => o.parent === series)
        .map((o) => o.label.tr);
    expect(labels('hyundai-i20')).toContain('Active 1.4 MPI');
    expect(labels('ford-tourneo-courier')).toContain('1.5 TDCi');
    expect(labels('byd-seal-u')).toContain('1.5 DM-i');
    expect(options('brand').map((o) => o.value)).toEqual(
      expect.arrayContaining(['karsan', 'reeder', 'volta', 'pagani', 'kuba']),
    );
  });

  it('seri adları dile göre: 3 Serisi, Серия 3, 3 Series', () => {
    const label = (key: string, value: string) =>
      options(key).find((o) => o.value === value)?.label;
    expect(label('series', 'bmw-3-series')).toEqual({
      tr: '3 Serisi',
      bg: 'Серия 3',
      en: '3 Series',
    });
    expect(label('series', 'mercedes-benz-c-class')).toEqual({
      tr: 'C Serisi',
      bg: 'C-класа',
      en: 'C-Class',
    });
    expect(label('series', 'ford-f-series')).toMatchObject({ tr: 'F Serisi', bg: 'Серия F' });
    expect(label('model', 'abarth-500-ev')).toEqual({
      tr: 'Elektrikli',
      bg: 'Електрически',
      en: 'Electric',
    });
  });

  it('beygir ve motor hacmi isteğe bağlı, süzülebilir', () => {
    expect(attribute(cars, 'powerHp')).toMatchObject({ type: 'NUMBER', min: 1, max: 2000 });
    expect(attribute(cars, 'engineCc')).toMatchObject({ type: 'NUMBER', min: 0, max: 10_000 });
    for (const key of ['powerHp', 'engineCc']) {
      expect(attribute(cars, key)!.filterable).toBe(true);
      expect(attribute(cars, key)!.required ?? false).toBe(false);
    }
  });

  it('vasıta kategorileri referans sırasıyla', () => {
    expect(find(CATALOG, 'vehicles')!.children!.map((c) => c.key.split('.')[1])).toEqual([
      'cars',
      'suv',
      'electric',
      'motorcycles',
      'vans',
      'commercial',
      'rental',
      'marine',
      'damaged',
      'caravans',
      'classic',
      'air',
      'atv',
      'utv',
    ]);
  });

  it('otomobil benzeri kategoriler listeyi kopyalamaz, otomobilinkini kullanır', () => {
    for (const key of ['suv', 'electric', 'vans', 'rental', 'damaged', 'classic']) {
      const category = find(CATALOG, `vehicles.${key}`)!;
      for (const name of ['brand', 'series', 'model']) {
        const shared = attribute(category, name)!;
        expect(shared.optionsFrom, `${key}.${name}`).toBe('vehicles.cars');
        expect(shared.options, `${key}.${name}`).toBeUndefined();
        expect(shared.dependsOn).toBe(attribute(cars, name)!.dependsOn);
      }
    }
  });

  it('gövde şeması gösterilen kategorilerin parça alanları var', () => {
    const all = find(CATALOG, 'vehicles')!.children!;
    for (const category of all) {
      expect(!!attribute(category, BODY_PARTS[0]!.key), category.key).toBe(
        hasBodyParts(category.key),
      );
    }
  });

  it('teknede ve hava aracında kilometre istenmez; karavanda yakıt da istenmez', () => {
    for (const key of ['marine', 'air', 'caravans']) {
      expect(attribute(find(CATALOG, `vehicles.${key}`)!, 'km')?.required, key).toBe(false);
    }
    expect(attribute(find(CATALOG, 'vehicles.caravans')!, 'fuel')?.required).toBe(false);
  });
});

describe('ikinci el ve moda ağacı (giydirme c2)', () => {
  const leaves = (node: SeedCategory): SeedCategory[] =>
    node.children?.length ? node.children.flatMap(leaves) : [node];

  it('kök adı "İkinci El"', () => {
    expect(find(CATALOG, 'secondHand')!.name).toEqual({
      tr: 'İkinci El',
      bg: 'Втора употреба',
      en: 'Second-hand',
    });
  });

  it('moda ilk seviyeleri gruplu: her grup en az iki yapraklı, anahtarlar üstün önekiyle', () => {
    for (const key of [
      'fashion.women',
      'fashion.men',
      'fashion.kids',
      'fashion.shoes',
      'fashion.bags',
    ]) {
      const node = find(CATALOG, key)!;
      expect(node.children?.length, key).toBeGreaterThanOrEqual(2);
      for (const group of node.children!) {
        expect(group.key.startsWith(`${key}.`), group.key).toBe(true);
        expect(group.children?.length, group.key).toBeGreaterThanOrEqual(2);
        for (const leaf of group.children!) {
          expect(leaf.key.startsWith(`${group.key}.`), leaf.key).toBe(true);
          expect(leaf.children ?? []).toHaveLength(0);
        }
      }
    }
  });

  it('ikinci el alt kategorileri yapraklı; elektroniğin eski yaprakları yerinde', () => {
    for (const key of ['secondHand.electronics', 'secondHand.home', 'secondHand.hobby']) {
      expect(leaves(find(CATALOG, key)!).length, key).toBeGreaterThanOrEqual(4);
    }
    expect(find(CATALOG, 'secondHand.electronics.phones')).toBeDefined();
    expect(find(CATALOG, 'secondHand.electronics.computers')).toBeDefined();
  });

  it('ana sayfanın ve aramasının önerdiği kategoriler katalogda vardır', () => {
    for (const key of [...SEARCH_START_TOPICS, ...HOME_TOPICS])
      expect(find(CATALOG, key), key).toBeDefined();
  });

  it('bütün anahtarlar tekil; her adın üç dili dolu', () => {
    const all: SeedCategory[] = [];
    const walk = (nodes: readonly SeedCategory[]) =>
      nodes.forEach((n) => {
        all.push(n);
        walk(n.children ?? []);
      });
    walk(CATALOG);
    const keys = all.map((n) => n.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const node of all) {
      for (const locale of ['tr', 'bg', 'en'] as const) {
        expect(node.name[locale].trim().length, `${node.key}.${locale}`).toBeGreaterThan(0);
      }
    }
  });
});

describe('mağazalar kataloğu (giydirme d4)', () => {
  it('eklemeler var olan üst kategorilere bağlanır ve ağaçta sona gelir', () => {
    for (const [parent, added] of Object.entries(STORE_ADDITIONS)) {
      const children = find(CATALOG, parent)?.children ?? [];
      expect(
        children.slice(-added.length).map((c) => c.key),
        parent,
      ).toEqual(added.map((c) => c.key));
      for (const child of added) expect(child.key.startsWith(`${parent}.`), child.key).toBe(true);
    }
  });

  it('ilanı olabilecek eski yapraklar yaprak kalır', () => {
    for (const key of [
      'secondHand.electronics.phones',
      'secondHand.electronics.audio',
      'secondHand.home.furniture',
      'secondHand.home.kitchen',
      'secondHand.hobby.toys',
      'secondHand.hobby.books',
      'secondHand.hobby.sports',
      'fashion.women.dresses.dresses',
      'parts',
    ]) {
      expect(find(CATALOG, key)?.children ?? [], key).toHaveLength(0);
    }
  });

  it('sütyen ve çorabın bedeni kendi ölçüsüyle; harfli giyim bedeni zorlanmaz', () => {
    const sizes = (key: string) =>
      find(CATALOG, key)
        ?.attributes?.find((a) => a.key === 'size')
        ?.options?.map((o) => o.value) ?? [];
    expect(sizes('fashion.women.underwear.bras')).toEqual(expect.arrayContaining(['75b', '80c']));
    for (const key of ['fashion.women.underwear.socks', 'fashion.men.underwear.socks']) {
      expect(sizes(key), key).toEqual(expect.arrayContaining(['standard', '39-42']));
    }
  });

  it('yalnızca mağaza kategorileri katalogda var; Kozmetik ve Süpermarket kök', () => {
    for (const key of STORE_ONLY_CATEGORIES) expect(find(CATALOG, key), key).toBeDefined();
    expect(CATALOG.map((c) => c.key).slice(-2)).toEqual(['cosmetics', 'supermarket']);
  });
});

describe('mağaza bölümleri (giydirme d4)', () => {
  type Full = { key: string; name: SeedCategory['name']; children: Full[] };
  const full = (nodes: readonly SeedCategory[]): Full[] =>
    nodes.map((n) => ({ key: n.key, name: n.name, children: full(n.children ?? []) }));

  it('bölümlerdeki her anahtar katalogda var', () => {
    for (const { id, groups } of DEPARTMENTS) {
      for (const group of groups) {
        for (const key of [...(group.category ? [group.category] : []), ...(group.options ?? [])]) {
          expect(find(CATALOG, key), `${id}.${group.id}: ${key}`).toBeDefined();
        }
      }
    }
  });

  it('kombin parçalarının kategorileri katalogda var', () => {
    for (const key of OUTFIT_STYLES.flatMap((style) => Object.values(OUTFITS[style]))) {
      expect(find(CATALOG, key), key).toBeDefined();
    }
  });

  it('mağazada satılabilen her yaprak en az bir bölümden açılır', () => {
    const covered = new Set(
      DEPARTMENTS.flatMap(({ groups }) =>
        groups.flatMap((group) => group.options ?? (group.category ? [group.category] : [])),
      ),
    );
    const missing: string[] = [];
    const walk = (node: SeedCategory, open: boolean) => {
      const inside = open || covered.has(node.key);
      if (!node.children?.length && !inside) missing.push(node.key);
      node.children?.forEach((child) => walk(child, inside));
    };
    for (const key of ['fashion', 'secondHand', 'cosmetics', 'supermarket']) {
      walk(find(CATALOG, key)!, false);
    }
    expect(missing).toEqual([]);
  });

  it('bir grupta aynı adlı iki seçenek yok (üç dilde)', () => {
    for (const department of resolveDepartments(full(CATALOG))) {
      for (const group of department.groups) {
        for (const locale of ['tr', 'bg', 'en'] as const) {
          const names = group.options.map((o) => o.name[locale]);
          expect(new Set(names).size, `${department.id}.${group.id}.${locale}`).toBe(names.length);
        }
      }
    }
  });
});
