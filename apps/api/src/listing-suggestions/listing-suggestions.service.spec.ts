import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../auth/auth.types.js';
import type { CategoryNode } from '../catalog/catalog.service.js';
import { testEnv } from '../test-env.js';
import { DevImageSuggester } from './dev-image-suggester.js';
import { ImageSuggester } from './image-suggester.js';
import {
  ListingSuggestionsService,
  SUGGESTION_MAX_BYTES,
  suggestionPrefix,
} from './listing-suggestions.service.js';

const USER = '01900000-0000-7000-8000-000000000001';
const auth = { userId: USER, market: 'TR', sessionId: 's', publicId: 'p' } as unknown as AuthUser;
const FILE = '0b6f6a3e-58c5-4c8a-9a51-1e0b5a1f2c3d';
const KEY = `${suggestionPrefix(auth)}${FILE}`;

const node = (id: string, children: CategoryNode[] = [], type = 'PHYSICAL'): CategoryNode => ({
  id,
  key: id,
  name: `ad-${id}`,
  slug: id,
  listingType: type,
  icon: null,
  children,
});
const TREE = [
  node('vasita', [node('otomobil', [], 'VEHICLE')]),
  node('elektronik', [node('telefon'), node('bilgisayar')]),
  node('moda', [node('ayakkabi')]),
  node('cosmetics', [node('cosmetics.lips')]),
];

function setup(
  options: {
    object?: { contentType: string; size: number } | undefined;
    categoryIds?: string[];
    title?: string | null;
    limit?: string;
    redisDown?: boolean;
  } = {},
) {
  const storage = {
    createUpload: vi.fn(async (key: string, contentType: string, size: number) => ({
      key,
      uploadUrl: 'https://s3.test/put',
      headers: { 'Content-Type': contentType, 'Content-Length': String(size) },
      expiresIn: 600,
    })),
    head: vi.fn(async () =>
      'object' in options ? options.object : { contentType: 'image/jpeg', size: 50_000 },
    ),
    get: vi.fn(async () => new Uint8Array([1, 2, 3])),
    createDownload: vi.fn(async () => 'https://s3.test/get'),
    delete: vi.fn(async () => undefined),
  };
  let count = 0;
  const client = { incr: vi.fn(async () => ++count), expire: vi.fn(async () => 1) };
  const redis = {
    ready: vi.fn(async () => {
      if (options.redisDown) throw new Error('down');
      return client;
    }),
  };
  const catalog = { tree: vi.fn(async () => TREE) };
  class Fake extends ImageSuggester {
    suggest = vi.fn(
      async (
        _m: unknown,
        _l: unknown,
        image: { read(): Promise<Uint8Array>; url(): Promise<string> },
      ) => {
        await image.read();
        await image.url();
        return { categoryIds: options.categoryIds ?? [], title: options.title ?? null };
      },
    );
  }
  const suggester = new Fake();
  const service = new ListingSuggestionsService(
    suggester,
    storage as never,
    catalog as never,
    redis as never,
    testEnv({ LISTING_SUGGESTIONS_PER_DAY: options.limit ?? '30' }),
  );
  return { service, storage, client, suggester };
}

describe('ListingSuggestionsService', () => {
  it('yükleme adresi kullanıcının önekinde ve sınırları denetler', async () => {
    const { service, storage } = setup();
    const ticket = await service.createUpload(auth, 'image/jpeg', 40_000);
    expect(ticket.key).toMatch(new RegExp(`^uploads/suggestions/tr/${USER}/[0-9a-f-]{36}$`));
    expect(storage.createUpload).toHaveBeenCalledWith(ticket.key, 'image/jpeg', 40_000);
    await expect(service.createUpload(auth, 'image/gif', 10)).rejects.toMatchObject({
      key: 'listing.errors.photoTypeInvalid',
    });
    await expect(
      service.createUpload(auth, 'image/jpeg', SUGGESTION_MAX_BYTES + 1),
    ).rejects.toMatchObject({ key: 'listing.errors.photoTooLarge' });
  });

  it('yalnızca markette görünen yaprakları, yolu ve türüyle döner; dosyayı siler', async () => {
    const { service, storage, suggester, client } = setup({
      categoryIds: [
        'elektronik',
        'telefon',
        'yok',
        'telefon',
        'cosmetics.lips',
        'otomobil',
        'ayakkabi',
        'bilgisayar',
      ],
      title: '  iPhone 13 128 GB  ',
    });
    await expect(service.suggest(auth, 'tr', KEY)).resolves.toEqual({
      categories: [
        { id: 'telefon', name: 'ad-telefon', parents: ['ad-elektronik'], listingType: 'PHYSICAL' },
        { id: 'otomobil', name: 'ad-otomobil', parents: ['ad-vasita'], listingType: 'VEHICLE' },
        { id: 'ayakkabi', name: 'ad-ayakkabi', parents: ['ad-moda'], listingType: 'PHYSICAL' },
      ],
      title: 'iPhone 13 128 GB',
    });
    expect(suggester.suggest).toHaveBeenCalledWith('TR', 'tr', expect.anything(), 3);
    expect(storage.get).toHaveBeenCalledWith(KEY, SUGGESTION_MAX_BYTES);
    expect(storage.delete).toHaveBeenCalledWith(KEY);
    expect(client.expire).toHaveBeenCalledWith(`suggest:TR:${USER}`, 86_400);
  });

  it('başkasının veya biçimsiz anahtarı reddeder', async () => {
    const { service, storage } = setup();
    const other = `uploads/suggestions/tr/01900000-0000-7000-8000-000000000002/${FILE}`;
    for (const key of [other, `${suggestionPrefix(auth)}../x`, 'uploads/listings/tr/x']) {
      await expect(service.suggest(auth, 'tr', key)).rejects.toMatchObject({
        key: 'listing.errors.photoMissing',
      });
    }
    expect(storage.head).not.toHaveBeenCalled();
  });

  it('yüklenmemiş veya büyük dosyada hata verir ve yine siler', async () => {
    const missing = setup({ object: undefined });
    await expect(missing.service.suggest(auth, 'tr', KEY)).rejects.toMatchObject({
      key: 'listing.errors.photoMissing',
    });
    const large = setup({ object: { contentType: 'image/jpeg', size: SUGGESTION_MAX_BYTES + 1 } });
    await expect(large.service.suggest(auth, 'tr', KEY)).rejects.toMatchObject({
      key: 'listing.errors.photoTooLarge',
    });
    expect(large.storage.delete).toHaveBeenCalledWith(KEY);
    expect(large.suggester.suggest).not.toHaveBeenCalled();
  });

  it('günlük sınırı aşınca 429; Redis yoksa 503', async () => {
    const { service } = setup({ limit: '1' });
    await service.suggest(auth, 'tr', KEY);
    const error = await service.suggest(auth, 'tr', KEY).catch((e: unknown) => e);
    expect(error).toMatchObject({ key: 'listing.errors.suggestionLimit' });
    expect((error as { getStatus(): number }).getStatus()).toBe(429);
    const down = setup({ redisDown: true });
    await expect(down.service.suggest(auth, 'tr', KEY)).rejects.toMatchObject({
      key: 'common.errors.unavailable',
    });
  });

  it('boş başlık önerisini boş döner; silme hatası yanıtı bozmaz', async () => {
    const { service, storage } = setup({ title: '   ' });
    storage.delete.mockRejectedValueOnce(new Error('s3'));
    await expect(service.suggest(auth, 'tr', KEY)).resolves.toEqual({
      categories: [],
      title: null,
    });
  });
});

describe('DevImageSuggester', () => {
  it('en çok yayında ilanı olan kategorileri önerir', async () => {
    const groupBy = vi.fn(async () => [{ categoryId: 'telefon' }, { categoryId: 'otomobil' }]);
    const databases = { db: vi.fn(() => ({ listing: { groupBy } })) };
    const suggester = new DevImageSuggester(databases as never);
    await expect(suggester.suggest('BG', 'bg', {}, 3)).resolves.toEqual({
      categoryIds: ['telefon', 'otomobil'],
      title: null,
    });
    expect(databases.db).toHaveBeenCalledWith('BG');
    expect(groupBy).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: 'ACTIVE' }, take: 12 }),
    );
  });
});
