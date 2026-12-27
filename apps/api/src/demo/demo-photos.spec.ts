import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadPhotoLibrary, photoPlan, photoSubjects } from './demo-photos.js';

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
    expect(plan.get('c')).toEqual([{ file: '/p/cars/1.jpg', crop: 0 }]);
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
