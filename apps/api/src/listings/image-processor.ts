import sharp, { type Sharp } from 'sharp';

/** Üretilen WebP boyutları (uzun kenar, px). İlki vitrin küçük resmidir ve filigransızdır. */
export const PHOTO_SIZES = [320, 800, 1600] as const;
export type PhotoSize = (typeof PHOTO_SIZES)[number];

/** Kabul edilen girdi biçimleri (sharp'ın baytlardan okuduğu biçim). */
const INPUT_FORMATS = new Set(['jpeg', 'png', 'webp']);
/** Dekompresyon bombasına karşı en fazla piksel (50 MP). */
export const MAX_INPUT_PIXELS = 50_000_000;
const WEBP_QUALITY = 80;

export class ImageRejected extends Error {
  constructor(readonly reason: 'unsupported_format' | 'unreadable' | 'too_many_pixels') {
    super(reason);
  }
}

export interface ProcessedImage {
  readonly width: number;
  readonly height: number;
  readonly dHash: string;
  readonly variants: readonly { size: PhotoSize; body: Uint8Array }[];
}

/**
 * Filigran: "ARGUS" harfleri çizgi olarak (yazı tipi gerekmez; sunucu imajında font yok).
 * Koyu dış çizgi ve açık iç çizgi her zeminde okunur.
 */
const LETTERS = [
  'M0,10 L5,0 L10,10 M2.5,5 L7.5,5',
  'M0,10 L0,0 L7,0 Q10,0 10,2.5 Q10,5 7,5 L0,5 M5,5 L10,10',
  'M10,2 Q10,0 5,0 Q0,0 0,5 Q0,10 5,10 Q10,10 10,6 L10,5 L6,5',
  'M0,0 L0,7 Q0,10 5,10 Q10,10 10,7 L10,0',
  'M10,1.5 Q9,0 5,0 Q0,0 0,2.5 Q0,5 5,5 Q10,5 10,7.5 Q10,10 5,10 Q1,10 0,8.5',
];
const MARK_WIDTH = LETTERS.length * 10 + (LETTERS.length - 1) * 4;

/** Bundan dar görsele filigran konmaz (işaret okunmaz, görseli kaplar). */
const MIN_WATERMARK_WIDTH = 200;

function withWatermark(image: Sharp, width: number, height: number): Sharp {
  const { svg, w, h } = watermark(width);
  const margin = Math.round(width * 0.025);
  return image.composite([
    {
      input: svg,
      left: Math.max(0, width - w - margin),
      top: Math.max(0, height - h - margin),
    },
  ]);
}

function watermark(width: number): { svg: Buffer; w: number; h: number } {
  const scale = Math.max(1, (width * 0.18) / MARK_WIDTH);
  const w = Math.ceil((MARK_WIDTH + 4) * scale);
  const h = Math.ceil(14 * scale);
  const path = LETTERS.map((d, i) => `<path transform="translate(${i * 14},0)" d="${d}"/>`).join(
    '',
  );
  const group = (stroke: string, opacity: number, strokeWidth: number) =>
    `<g fill="none" stroke="${stroke}" stroke-opacity="${opacity}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${path}</g>`;
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><g transform="scale(${scale}) translate(2,2)">${group('#000', 0.35, 2.6)}${group('#fff', 0.75, 1.4)}</g></svg>`,
  );
  return { svg, w, h };
}

/** Algısal özet: 9×8 gri ölçek, yatay komşu karşılaştırması, 64 bit onaltılık. */
async function dHash(image: Sharp): Promise<string> {
  const pixels = await image.clone().greyscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer();
  let bits = 0n;
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      bits = (bits << 1n) | (pixels[y * 9 + x]! > pixels[y * 9 + x + 1]! ? 1n : 0n);
    }
  }
  return bits.toString(16).padStart(16, '0');
}

/**
 * Yüklenen görseli işler: biçimi baytlardan doğrular, yönü düzeltir, tüm meta verileri
 * (EXIF, GPS, ICC, XMP) atar, üç WebP boyutu üretir; 800 ve 1600'e filigran ekler.
 */
export async function processImage(input: Uint8Array): Promise<ProcessedImage> {
  const source = await openImage(input);
  try {
    // Yön EXIF'e göre düzeltilir; çıktıya hiçbir meta veri yazılmaz (sharp varsayılanı).
    const upright = sharp(await source.rotate().toBuffer());
    const { width = 0, height = 0 } = await upright.metadata();
    const variants: { size: PhotoSize; body: Uint8Array }[] = [];
    for (const size of PHOTO_SIZES) {
      const resized = sharp(
        await upright
          .clone()
          .resize(size, size, { fit: 'inside', withoutEnlargement: true })
          .toBuffer(),
      );
      const { width: w = 0, height: h = 0 } = await resized.metadata();
      const marked =
        size === PHOTO_SIZES[0] || w < MIN_WATERMARK_WIDTH ? resized : withWatermark(resized, w, h);
      variants.push({ size, body: await marked.webp({ quality: WEBP_QUALITY }).toBuffer() });
    }
    return { width, height, dHash: await dHash(upright), variants };
  } catch (error) {
    if (error instanceof ImageRejected) throw error;
    throw new ImageRejected('unreadable');
  }
}

/** Mesaj fotoğrafı boyutları: sohbet küçük resmi ve tam boy (filigransız, gizli). */
export const MESSAGE_PHOTO_SIZES = [320, 1600] as const;
export type MessagePhotoSize = (typeof MESSAGE_PHOTO_SIZES)[number];

export interface ProcessedMessageImage {
  readonly width: number;
  readonly height: number;
  readonly variants: readonly { size: MessagePhotoSize; body: Uint8Array }[];
}

/**
 * Mesaj fotoğrafı (Faz 4d): ilan fotoğrafıyla aynı denetim ve meta veri temizliği (konum
 * bilgisi karşı tarafa gitmez); filigran yok, yalnızca iki boyut.
 */
export async function processMessageImage(input: Uint8Array): Promise<ProcessedMessageImage> {
  const source = await openImage(input);
  try {
    const upright = sharp(await source.rotate().toBuffer());
    const { width = 0, height = 0 } = await upright.metadata();
    const variants: { size: MessagePhotoSize; body: Uint8Array }[] = [];
    for (const size of MESSAGE_PHOTO_SIZES) {
      const body = await upright
        .clone()
        .resize(size, size, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: WEBP_QUALITY })
        .toBuffer();
      variants.push({ size, body });
    }
    return { width, height, variants };
  } catch (error) {
    if (error instanceof ImageRejected) throw error;
    throw new ImageRejected('unreadable');
  }
}

/** Hikâye kartındaki fotoğraf alanı (ADR-0150). */
export const STORY_PHOTO = { width: 936, height: 840 } as const;
/** Fotoğrafın en az bu kadarı görünecekse kırpılır; yoksa tamamı bulanık zeminde durur. */
const MIN_VISIBLE = 0.8;

/**
 * Hikâye kartının fotoğrafı: kartı çizen kütüphane WebP okumaz, JPEG üretilir. Geniş araç ve dik
 * kıyafet fotoğrafı kırpılmaz; kalan yeri fotoğrafın bulanık hali doldurur.
 */
export async function storyPhoto(input: Uint8Array): Promise<Buffer> {
  const image = await openImage(input);
  const { width = 1, height = 1 } = await image.metadata();
  const wanted = STORY_PHOTO.width / STORY_PHOTO.height;
  const ratio = width / height;
  const cover = image.clone().resize({ ...STORY_PHOTO, fit: 'cover' });
  if (Math.min(ratio, wanted) / Math.max(ratio, wanted) >= MIN_VISIBLE) {
    return cover.jpeg({ quality: 86 }).toBuffer();
  }
  const whole = await image
    .clone()
    .resize({ ...STORY_PHOTO, fit: 'inside' })
    .png()
    .toBuffer();
  return cover
    .blur(28)
    .modulate({ brightness: 0.6 })
    .composite([{ input: whole }])
    .jpeg({ quality: 86 })
    .toBuffer();
}

/** Biçim ve piksel sınırını yalnızca başlıktan denetler (pikseller çözülmeden). */
async function openImage(input: Uint8Array): Promise<Sharp> {
  const meta = await sharp(input, { limitInputPixels: false })
    .metadata()
    .catch(() => {
      throw new ImageRejected('unreadable');
    });
  const format = meta.format as string | undefined;
  const pixels = (meta.width ?? 0) * (meta.height ?? 0);
  if (!format || !INPUT_FORMATS.has(format)) throw new ImageRejected('unsupported_format');
  if (pixels > MAX_INPUT_PIXELS) throw new ImageRejected('too_many_pixels');
  return sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' });
}
