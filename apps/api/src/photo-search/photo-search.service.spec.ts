import { getMarketConfig } from '@argus/config';
import { EmbedderUnavailable } from './image-embedder.js';
import { PhotoSearchService } from './photo-search.service.js';
import { packVector, PhotoUnreadable, unpackVector } from './photo-vector.js';

const VECTOR = packVector(Float32Array.from({ length: 384 }, (_, i) => Math.cos(i)));

function setup(options: { redisDown?: boolean } = {}) {
  const values = new Map<string, string>();
  const client = {
    set: vi.fn(async (key: string, value: string, ..._ttl: unknown[]) => {
      values.set(key, value);
      return 'OK';
    }),
    getex: vi.fn(async (key: string, ..._ttl: unknown[]) => values.get(key) ?? null),
  };
  const embed = vi.fn(async () => VECTOR);
  const service = new PhotoSearchService(
    { embed } as never,
    {
      ready: async () => {
        if (options.redisDown) throw new Error('kapalı');
        return client;
      },
    } as never,
  );
  return { service, client, embed, values };
}
const PHOTO = new Uint8Array([1]);

describe('PhotoSearchService', () => {
  it('yalnızca özeti saklar; kimlik bir saat ve yalnızca kendi marketinde geçerli', async () => {
    const { service, client, values } = setup();
    const { id } = await service.create('TR', PHOTO);
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect([...values.keys()]).toEqual([`photo-search:TR:${id}`]);
    expect(client.set.mock.calls[0]!.slice(2)).toEqual(['EX', 3600]);
    await expect(service.vector('TR', id)).resolves.toEqual(unpackVector(VECTOR));
    expect(client.getex.mock.calls[0]!.slice(1)).toEqual(['EX', 3600]);
    await expect(service.vector('BG', id)).rejects.toMatchObject({
      key: 'listing.errors.photoSearchExpired',
      status: 410,
    });
  });

  it('okunamayan fotoğraf 422; model ya da Redis çalışmıyorsa 503', async () => {
    const { service, embed } = setup();
    embed.mockRejectedValueOnce(new PhotoUnreadable());
    await expect(service.create('TR', PHOTO)).rejects.toMatchObject({
      key: 'listing.errors.photoSearchUnreadable',
      status: 422,
    });
    const unavailable = { key: 'listing.errors.photoSearchUnavailable', status: 503 };
    embed.mockRejectedValueOnce(new EmbedderUnavailable('x'));
    await expect(service.create('TR', PHOTO)).rejects.toMatchObject(unavailable);
    const down = setup({ redisDown: true });
    await expect(down.service.create('TR', PHOTO)).rejects.toMatchObject(unavailable);
    await expect(down.service.vector('TR', 'x')).rejects.toMatchObject(unavailable);
  });

  it('market ayarında kapalıysa fotoğrafa bakılmaz', async () => {
    const { service, embed } = setup();
    const settings = getMarketConfig('TR').listing.photoSearch as { enabled: boolean };
    settings.enabled = false;
    try {
      await expect(service.create('TR', PHOTO)).rejects.toMatchObject({ status: 503 });
      expect(embed).not.toHaveBeenCalled();
    } finally {
      settings.enabled = true;
    }
  });
});
