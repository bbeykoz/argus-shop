import sharp from 'sharp';
import { MemoryStorage } from '../../test/memory-storage.js';
import { rejection } from '../../test/kyc-helpers.js';
import type { ModerationRulesService } from '../moderation/moderation-rules.service.js';
import type { OcrService } from '../moderation/ocr.service.js';
import { compileRules } from '../moderation/scanner.js';
import type { StorageService } from '../storage/storage.service.js';
import {
  reviewPhotoFiles,
  ReviewPhotosService,
  reviewUploadPrefix,
} from './review-photos.service.js';

const ORDER = '0190a000-0000-7000-8000-000000000003';
const id = (n: number) => `0190a000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const prefix = reviewUploadPrefix('TR', ORDER);

function setup(texts: (string | null)[] | null = null) {
  const storage = new MemoryStorage();
  const ocr = { enabled: texts !== null, read: vi.fn(async () => texts?.shift() ?? null) };
  const rules = {
    ruleSet: vi.fn(async () =>
      compileRules([
        {
          id: 'r1',
          term: 'tabanca',
          locale: 'tr',
          wholeWord: false,
          action: 'REVIEW',
          reason: 'WEAPONS',
        },
      ]),
    ),
  };
  const photos = new ReviewPhotosService(
    storage as unknown as StorageService,
    ocr as unknown as OcrService,
    rules as unknown as ModerationRulesService,
  );
  return { storage, photos };
}

const image = (width = 2000, height = 1000) =>
  sharp({ create: { width, height, channels: 3, background: '#3366aa' } })
    .withExif({ IFD0: { Copyright: 'gizli' } })
    .jpeg()
    .toBuffer();

const kept = {
  id: id(9),
  publicKey: `public/reviews/tr/${ORDER}/${id(9)}`,
  width: 10,
  height: 10,
  flags: ['WEAPONS'],
};

describe('ReviewPhotosService', () => {
  it('yükleme adresi siparişin önekinde; tür ve boyut denetlenir', async () => {
    const { photos } = setup();
    const ticket = await photos.createUpload('TR', ORDER, 'image/jpeg', 1000);
    expect(ticket.key.startsWith(prefix)).toBe(true);
    expect(() => photos.createUpload('TR', ORDER, 'image/gif', 10)).toThrow();
    expect(() => photos.createUpload('TR', ORDER, 'image/jpeg', 10 ** 9)).toThrow();
  });

  it('yeni fotoğraf işlenir, meta verisi silinir, yükleme kalkar; kalan sırasını korur', async () => {
    const { storage, photos } = setup();
    const key = `${prefix}${id(1)}`;
    storage.upload(key, await image(), 'image/jpeg');
    const removed = { ...kept, id: id(8) };
    const result = await photos.prepare('TR', 'tr', ORDER, [key, kept.id, key], [removed, kept]);
    expect(result.photos).toHaveLength(2);
    const [added] = result.added;
    expect(result.photos).toEqual([added, kept]);
    expect(result.removed).toEqual([removed]);
    expect(added).toMatchObject({ width: 2000, height: 1000, flags: [] });
    const files = reviewPhotoFiles(added!.publicKey);
    expect([...storage.objects.keys()].sort()).toEqual([...files].sort());
    for (const file of files) {
      expect(storage.objects.get(file)?.cacheControl).toContain('immutable');
      expect((await sharp(storage.binaries.get(file)).metadata()).exif).toBeUndefined();
    }
    expect(photos.view(added!)).toMatchObject({
      id: added!.id,
      thumb: expect.stringContaining('-320.webp'),
      full: expect.stringContaining('-1600.webp'),
    });
    await photos.remove([added!]);
    expect(storage.objects.size).toBe(0);
  });

  it('başka siparişin anahtarı, olmayan dosya, bozuk görsel ve fazla fotoğraf reddedilir', async () => {
    const { storage, photos } = setup();
    const prepare = (wanted: string[]) => rejection(photos.prepare('TR', 'tr', ORDER, wanted));
    expect((await prepare([`uploads/reviews/tr/${id(7)}/${id(1)}`])).key).toBe(
      'listing.errors.photoMissing',
    );
    expect((await prepare([`${prefix}../x`])).key).toBe('listing.errors.photoMissing');
    expect((await prepare([`${prefix}${id(1)}`])).key).toBe('listing.errors.photoMissing');
    const broken = `${prefix}${id(2)}`;
    storage.upload(broken, new Uint8Array([1, 2, 3]), 'image/jpeg');
    expect((await prepare([broken])).key).toBe('review.errors.photoInvalid');
    expect(storage.objects.has(broken)).toBe(false);
    expect((await prepare([1, 2, 3, 4, 5].map((n) => `${prefix}${id(n)}`))).key).toBe(
      'review.errors.tooManyPhotos',
    );
  });

  it('fotoğraftaki telefon reddedilir ve hiçbir dosya yayınlanmaz; öbür yükleme durur', async () => {
    const { storage, photos } = setup(['güzel kutu', 'Ara: 0532 123 45 67']);
    const keys = [1, 2].map((n) => `${prefix}${id(n)}`);
    for (const key of keys) storage.upload(key, await image(400, 300), 'image/jpeg');
    const error = await rejection(photos.prepare('TR', 'tr', ORDER, keys));
    expect(error.key).toBe('review.errors.photoContact');
    expect([...storage.objects.keys()]).toEqual([keys[0]]);
  });

  it('şüpheli yazı ve marka adresi moderatöre işaretlenir', async () => {
    const { storage, photos } = setup(['oyuncak tabanca', 'www.samsung.com']);
    const keys = [1, 2].map((n) => `${prefix}${id(n)}`);
    for (const key of keys) storage.upload(key, await image(400, 300), 'image/jpeg');
    const { added } = await photos.prepare('TR', 'tr', ORDER, keys);
    expect(added.map((photo) => photo.flags)).toEqual([['WEAPONS'], ['CONTACT_LINK']]);
  });
});
