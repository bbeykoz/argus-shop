import { PhotoEmbeddings } from './photo-embeddings.service.js';
import { EmbedderUnavailable } from './image-embedder.js';
import { PhotoUnreadable } from './photo-vector.js';

const READY = { status: 'READY', publicKey: 'public/p', embedding: null };

function setup(photo: Record<string, unknown> | null) {
  const updateMany = vi.fn(async (_input: { data: { embedding: Uint8Array } }) => ({ count: 1 }));
  const storage = { get: vi.fn(async () => new Uint8Array([1])) };
  const embed = vi.fn(async () => new Uint8Array(384).fill(5));
  const service = new PhotoEmbeddings(
    { db: () => ({ listingPhoto: { findUnique: async () => photo, updateMany } }) } as never,
    storage as never,
    { embed } as never,
  );
  return { service, storage, embed, updateMany };
}

describe('PhotoEmbeddings', () => {
  it('orta boydan özeti çıkarır ve saklar', async () => {
    const { service, storage, updateMany } = setup(READY);
    await expect(service.process('TR', 'p')).resolves.toBe('stored');
    expect(storage.get).toHaveBeenCalledWith('public/p-800.webp', expect.any(Number));
    expect(updateMany.mock.calls[0]![0].data.embedding).toHaveLength(384);
  });

  it('okunamayan fotoğraf boş değerle işaretlenir, yeniden denenmez', async () => {
    const { service, embed, updateMany } = setup(READY);
    embed.mockRejectedValueOnce(new PhotoUnreadable());
    await expect(service.process('TR', 'p')).resolves.toBe('unreadable');
    expect(updateMany.mock.calls[0]![0].data.embedding).toHaveLength(0);
  });

  it('model çalışmıyorsa hata kuyruğa döner', async () => {
    const { service, embed, updateMany } = setup(READY);
    embed.mockRejectedValueOnce(new EmbedderUnavailable('kapalı'));
    await expect(service.process('TR', 'p')).rejects.toThrow('kapalı');
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('silinmiş, hazır olmayan ya da özeti olan fotoğraf atlanır', async () => {
    for (const photo of [
      null,
      { ...READY, status: 'PROCESSING' },
      { ...READY, publicKey: null },
      { ...READY, embedding: new Uint8Array(0) },
    ]) {
      const { service, embed } = setup(photo);
      await expect(service.process('TR', 'p')).resolves.toBe('skipped');
      expect(embed).not.toHaveBeenCalled();
    }
  });
});
