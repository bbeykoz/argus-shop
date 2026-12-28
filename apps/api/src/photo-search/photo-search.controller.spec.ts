import { Readable } from 'node:stream';
import { PhotoSearchController, PHOTO_SEARCH_MAX_BYTES } from './photo-search.controller.js';

const request = (body: Buffer, type?: string) =>
  Object.assign(Readable.from([body.subarray(0, 2), body.subarray(2)]), {
    headers: type ? { 'content-type': type } : {},
  }) as never;

function setup() {
  const photos = { create: vi.fn(async (_market: string, _image: Uint8Array) => ({ id: 'x' })) };
  return { controller: new PhotoSearchController(photos as never), photos };
}
const ctx = { market: 'BG', locale: 'bg' } as never;

describe('PhotoSearchController', () => {
  it('gövdeyi parça parça okur ve istenen markette arar', async () => {
    const { controller, photos } = setup();
    await expect(
      controller.create(ctx, request(Buffer.from('abcdef'), 'image/jpeg; charset=x')),
    ).resolves.toEqual({ id: 'x' });
    expect(photos.create.mock.calls[0]![0]).toBe('BG');
    expect(Buffer.from(photos.create.mock.calls[0]![1]).toString()).toBe('abcdef');
  });

  it('başka tür 415, büyük dosya 413; ikisi de modele gitmez', async () => {
    const { controller, photos } = setup();
    for (const type of ['image/gif', undefined]) {
      await expect(controller.create(ctx, request(Buffer.from('abc'), type))).rejects.toMatchObject(
        { status: 415 },
      );
    }
    await expect(
      controller.create(ctx, request(Buffer.alloc(PHOTO_SEARCH_MAX_BYTES + 1), 'image/png')),
    ).rejects.toMatchObject({ key: 'listing.errors.photoTooLarge', status: 413 });
    expect(photos.create).not.toHaveBeenCalled();
  });
});
