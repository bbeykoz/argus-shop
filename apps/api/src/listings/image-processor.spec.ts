import sharp from 'sharp';
import {
  ImageRejected,
  PHOTO_SIZES,
  processImage,
  STORY_PHOTO,
  storyPhoto,
} from './image-processor.js';

/** Konum ve kişi bilgisi gömülü, yan yatmış (EXIF yön 6) bir JPEG. */
async function cameraJpeg(width = 3000, height = 2000) {
  return sharp({ create: { width, height, channels: 3, background: '#4a7' } })
    .composite([
      {
        input: Buffer.from(
          `<svg width="${width}" height="${height}"><circle cx="${width / 2}" cy="${height / 2}" r="${height / 3}" fill="#c33"/></svg>`,
        ),
      },
    ])
    .jpeg()
    .withExif({
      IFD0: { Artist: 'Gizli Kisi', Make: 'Telefon' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '41/1 0/1 0/1' },
    })
    .withMetadata({ orientation: 6 })
    .toBuffer();
}

describe('processImage', () => {
  it('yönü düzeltir, meta verileri atar, üç WebP boyutu üretir', async () => {
    const input = await cameraJpeg();
    const before = await sharp(input).metadata();
    expect(before.exif?.length).toBeGreaterThan(0);
    expect(before.orientation).toBe(6);

    const result = await processImage(input);
    // Yön 6: görsel dik durur.
    expect([result.width, result.height]).toEqual([2000, 3000]);
    expect(result.dHash).toMatch(/^[0-9a-f]{16}$/);
    expect(result.variants.map((v) => v.size)).toEqual([...PHOTO_SIZES]);
    for (const variant of result.variants) {
      const meta = await sharp(variant.body).metadata();
      expect(meta.format).toBe('webp');
      expect(Math.max(meta.width ?? 0, meta.height ?? 0)).toBe(variant.size);
      expect(meta.height).toBeGreaterThan(meta.width ?? 0);
      expect(meta.exif).toBeUndefined();
      expect(meta.xmp).toBeUndefined();
      expect(meta.orientation).toBeUndefined();
      expect(Buffer.from(variant.body).includes('Gizli')).toBe(false);
    }
  });

  it('filigran yalnızca büyük boyutlarda, köşede', async () => {
    const plain = await sharp({
      create: { width: 1600, height: 1200, channels: 3, background: '#808080' },
    })
      .png()
      .toBuffer();
    const result = await processImage(plain);
    const pixel = async (size: number, x: number, y: number) => {
      const body = result.variants.find((v) => v.size === size)!.body;
      const { data, info } = await sharp(body).raw().toBuffer({ resolveWithObject: true });
      const i = (Math.round(y * info.height) * info.width + Math.round(x * info.width)) * 3;
      return [data[i]!, data[i + 1]!, data[i + 2]!];
    };
    const corner = async (size: number) => {
      const body = result.variants.find((v) => v.size === size)!.body;
      const stats = await sharp(body).stats();
      return stats.channels[0]!.max - stats.channels[0]!.min;
    };
    // Düz gri görselde 320 boyutu tek renk kalır; 800 ve 1600'de filigran açık/koyu iz bırakır.
    expect(await corner(320)).toBeLessThan(5);
    expect(await corner(800)).toBeGreaterThan(40);
    expect(await corner(1600)).toBeGreaterThan(40);
    // Sol üst köşe filigransız.
    expect((await pixel(1600, 0.1, 0.1))[0]).toBeGreaterThan(120);
  });

  it('küçük görsel büyütülmez, dar görsele filigran konmaz', async () => {
    const small = await sharp({
      create: { width: 150, height: 100, channels: 3, background: '#808080' },
    })
      .webp()
      .toBuffer();
    const result = await processImage(small);
    for (const variant of result.variants) {
      const meta = await sharp(variant.body).metadata();
      expect([meta.width, meta.height]).toEqual([150, 100]);
      expect((await sharp(variant.body).stats()).channels[0]!.max).toBeLessThan(140);
    }
  });

  it('aynı görselin farklı boyutu yakın özet verir, farklı görsel uzak', async () => {
    const a = await processImage(await cameraJpeg(1200, 800));
    const b = await processImage(await cameraJpeg(600, 400));
    const other = await processImage(
      await sharp({ create: { width: 800, height: 800, channels: 3, background: '#fff' } })
        .composite([
          {
            input: Buffer.from(
              '<svg width="800" height="800"><rect x="0" y="0" width="400" height="800" fill="#000"/></svg>',
            ),
          },
        ])
        .png()
        .toBuffer(),
    );
    const distance = (x: string, y: string) =>
      [...(BigInt(`0x${x}`) ^ BigInt(`0x${y}`)).toString(2)].filter((c) => c === '1').length;
    expect(distance(a.dHash, b.dHash)).toBeLessThanOrEqual(4);
    expect(distance(a.dHash, other.dHash)).toBeGreaterThan(10);
  });

  it('desteklenmeyen, bozuk ve çok büyük görseli reddeder', async () => {
    const gif = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#000' } })
      .gif()
      .toBuffer();
    await expect(processImage(gif)).rejects.toMatchObject({ reason: 'unsupported_format' });
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>';
    await expect(processImage(Buffer.from(svg))).rejects.toMatchObject({
      reason: 'unsupported_format',
    });
    await expect(processImage(Buffer.from('not an image'))).rejects.toBeInstanceOf(ImageRejected);
    const jpeg = await cameraJpeg(400, 300);
    await expect(processImage(jpeg.subarray(0, jpeg.length / 2))).rejects.toMatchObject({
      reason: 'unreadable',
    });
    // 8000×7000 = 56 MP: sınırın üstü. Başlık okunur, piksel çözülmeden reddedilir.
    const huge = await sharp({
      create: { width: 8000, height: 7000, channels: 3, background: '#000' },
    })
      .png({ compressionLevel: 9 })
      .toBuffer();
    await expect(processImage(huge)).rejects.toMatchObject({ reason: 'too_many_pixels' });
  });
});

describe('storyPhoto', () => {
  /** Kenarları kırmızı, ortası yeşil WebP. */
  const framed = (width: number, height: number) =>
    sharp({ create: { width, height, channels: 3, background: '#e00000' } })
      .composite([
        {
          input: {
            create: {
              width: Math.round(width * 0.8),
              height: Math.round(height * 0.8),
              channels: 3,
              background: '#00a000',
            },
          },
        },
      ])
      .webp()
      .toBuffer();
  const pixel = async (image: Buffer, left: number, top: number) => {
    const { data } = await sharp(image)
      .extract({ left, top, width: 1, height: 1 })
      .raw()
      .toBuffer({ resolveWithObject: true });
    return [...data];
  };

  it.each([
    ['uygun', 1000, 900],
    ['geniş', 1600, 700],
    ['dik', 600, 1600],
  ])('%s fotoğraf kartın alanını doldurur, JPEG olur', async (_name, width, height) => {
    const meta = await sharp(await storyPhoto(await framed(width, height))).metadata();
    expect(meta.format).toBe('jpeg');
    expect([meta.width, meta.height]).toEqual([STORY_PHOTO.width, STORY_PHOTO.height]);
  });

  it('geniş fotoğrafın tamamı görünür, üstü ve altı koyu bulanık zemindir', async () => {
    const image = await storyPhoto(await framed(1600, 700));
    const middle = STORY_PHOTO.height / 2;
    // Sol kenardaki kırmızı şerit kırpılmadı.
    const [red, green] = await pixel(image, 8, middle);
    expect(red).toBeGreaterThan(180);
    expect(green).toBeLessThan(60);
    const [, backGreen] = await pixel(image, STORY_PHOTO.width / 2, 200);
    expect(backGreen).toBeLessThan(130);
  });

  it('görsel olmayan dosya reddedilir', async () => {
    await expect(storyPhoto(Buffer.from('merhaba'))).rejects.toBeInstanceOf(ImageRejected);
  });
});
