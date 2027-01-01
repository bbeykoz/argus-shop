import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { loadPhotoLibrary, photoPlan, photoSubjects, readPhoto } from './demo-photos.js';

const listing = (id: string, categoryKey: string, count = 1) => ({
  id,
  categoryKey,
  photos: Array.from({ length: count }, (_, view) => view),
});

describe('photoSubjects', () => {
  it('en yakın kategorinin konusu; dijital üründe fotoğraf yoktur', () => {
    expect(photoSubjects('vehicles.motorcycles')).toEqual(['motorcycle']);
    expect(photoSubjects('fashion.women.dresses.evening')).toEqual(['dress']);
    expect(photoSubjects('digital.epin')).toEqual([]);
  });
});

describe('photoPlan', () => {
  const library = new Map([
    ['cars', ['/p/cars/1.jpg', '/p/cars/2.jpg']],
    ['apartment', ['/p/apartment/1.jpg']],
    ['house', ['/p/house/1.jpg']],
    ['interior', ['/p/interior/1.jpg', '/p/interior/2.jpg']],
  ]);

  it('dosyaları sırayla dağıtır; öbür fotoğraflar aynı fotoğrafın yakın planıdır', () => {
    const plan = photoPlan(
      [listing('a', 'vehicles.cars', 3), listing('b', 'vehicles.cars'), listing('c', 'vehicles')],
      library,
    );
    expect(plan.get('a')).toEqual([
      { file: '/p/cars/1.jpg', crop: 0 },
      { file: '/p/cars/1.jpg', crop: 1 },
      { file: '/p/cars/1.jpg', crop: 2 },
    ]);
    expect(plan.get('b')).toEqual([{ file: '/p/cars/2.jpg', crop: 0 }]);
    // Dosyalar bitip başa dönünce kapak aynı görünmez.
    expect(plan.get('c')).toEqual([{ file: '/p/cars/1.jpg', crop: 1 }]);
  });

  it('konutun ikinci fotoğrafı içindendir; odanın dosyası yoksa yakın plan', () => {
    const plan = photoPlan(
      [listing('a', 'realEstate.housing.sale', 3), listing('b', 'realEstate.housing.rent', 2)],
      library,
    );
    expect(plan.get('a')).toEqual([
      { file: '/p/apartment/1.jpg', crop: 0 },
      { file: '/p/interior/1.jpg', crop: 0 },
      { file: '/p/apartment/1.jpg', crop: 2 },
    ]);
    expect(plan.get('b')).toEqual([
      { file: '/p/house/1.jpg', crop: 0 },
      { file: '/p/interior/2.jpg', crop: 0 },
    ]);
  });

  it('aracın kendi klasörü varsa fotoğraflar oradan; eksik kalan yakın plandır', () => {
    const own = new Map([...library, ['vw-golf', ['/p/vw-golf/0.jpg', '/p/vw-golf/1.jpg']]]);
    const plan = photoPlan(
      [
        { ...listing('a', 'vehicles.cars', 3), subject: 'vw-golf' },
        { ...listing('b', 'vehicles.cars'), subject: 'klasörü-yok' },
      ],
      own,
    );
    expect(plan.get('a')).toEqual([
      { file: '/p/vw-golf/0.jpg', crop: 0 },
      { file: '/p/vw-golf/1.jpg', crop: 0 },
      { file: '/p/vw-golf/0.jpg', crop: 2 },
    ]);
    expect(plan.get('b')).toEqual([{ file: '/p/cars/1.jpg', crop: 0 }]);
  });

  it('yedek konu, ilkinin dosyası varken karışmaz; `+` ile yazılan konular sırayla gelir', () => {
    const toys = new Map([
      ['cat', ['/p/cat/1.jpg']],
      ['sofa', ['/p/sofa/1.jpg']],
      ['chair', ['/p/chair/1.jpg']],
    ]);
    const files = (key: string, library: Map<string, string[]>) =>
      [
        ...photoPlan(
          ['a', 'b'].map((id) => listing(id, key)),
          library,
        ).values(),
      ].map(([photo]) => photo!.file);
    expect(files('supermarket.pets.catFood', toys)).toEqual(['/p/cat/1.jpg', '/p/cat/1.jpg']);
    const bowl = new Map([...toys, ['catfood', ['/p/catfood/1.jpg']]]);
    expect(files('supermarket.pets.catFood', bowl)).toEqual([
      '/p/catfood/1.jpg',
      '/p/catfood/1.jpg',
    ]);
    expect(files('secondHand.home.furniture', toys)).toEqual(['/p/sofa/1.jpg', '/p/chair/1.jpg']);
  });

  it('konusunun dosyası olmayan ilan plana girmez (çizimle kalır)', () => {
    const plan = photoPlan([listing('a', 'animals'), listing('b', 'digital.epin')], library);
    expect(plan.size).toBe(0);
  });
});

describe('loadPhotoLibrary', () => {
  it('konu klasörlerindeki görselleri okur; başka dosyalara bakmaz', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'argus-photos-'));
    try {
      await mkdir(join(dir, 'cars'));
      await mkdir(join(dir, 'empty'));
      for (const file of ['cars/b.jpg', 'cars/a.png', 'cars/sources.json', 'notes.txt']) {
        await writeFile(join(dir, file), '');
      }
      expect([...(await loadPhotoLibrary(dir))]).toEqual([
        ['cars', [join(dir, 'cars/a.png'), join(dir, 'cars/b.jpg')]],
      ]);
    } finally {
      await rm(dir, { recursive: true });
    }
  });
});

describe('readPhoto', () => {
  it('yakın plan, EXIF yönü uygulandıktan sonra kesilir', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'argus-photos-'));
    try {
      const file = join(dir, 'phone.jpg');
      await sharp({ create: { width: 1000, height: 500, channels: 3, background: '#345' } })
        .withMetadata({ orientation: 6 })
        .jpeg()
        .toFile(file);
      const { width = 0, height = 0 } = await sharp(await readPhoto({ file, crop: 1 })).metadata();
      expect([width, height]).toEqual([300, 600]);
    } finally {
      await rm(dir, { recursive: true });
    }
  });
});
