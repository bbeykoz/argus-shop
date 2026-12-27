import sharp from 'sharp';
import { MAX_INPUT_PIXELS } from '../listings/image-processor.js';

/** Görsel özetin boyutu (DINOv2-small). Dizin eşlemesi aynı sayıyı kullanır. */
export const VECTOR_SIZE = 384;
/** Modelin girdisi: kenarı 224 piksel kare. */
export const INPUT_SIDE = 224;
/** Kısa kenar buna getirilir, ortası alınır (modelin eğitildiği hazırlık). */
const RESIZE_SIDE = 256;
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

/** Dosya görsel değil ya da bozuk. */
export class PhotoUnreadable extends Error {
  constructor() {
    super('Fotoğraf okunamadı');
    this.name = 'PhotoUnreadable';
  }
}

/** Fotoğrafı modelin girdisine çevirir: üç renk kanalı ardışık, ortalamaya göre ölçekli. */
export async function toModelInput(image: Uint8Array): Promise<Float32Array> {
  let pixels: Uint8Array;
  try {
    pixels = await sharp(image, { limitInputPixels: MAX_INPUT_PIXELS })
      .rotate()
      .resize(RESIZE_SIDE, RESIZE_SIDE, { fit: 'cover' })
      .extract({
        left: (RESIZE_SIDE - INPUT_SIDE) / 2,
        top: (RESIZE_SIDE - INPUT_SIDE) / 2,
        width: INPUT_SIDE,
        height: INPUT_SIDE,
      })
      .flatten({ background: '#fff' })
      .toColourspace('srgb')
      .raw()
      .toBuffer();
  } catch {
    throw new PhotoUnreadable();
  }
  const size = INPUT_SIDE * INPUT_SIDE;
  const channels = pixels.length / size;
  const input = new Float32Array(3 * size);
  for (let i = 0; i < size; i += 1) {
    for (let c = 0; c < 3; c += 1) {
      const value = pixels[i * channels + Math.min(c, channels - 1)]! / 255;
      input[c * size + i] = (value - MEAN[c]!) / STD[c]!;
    }
  }
  return input;
}

/**
 * Modelin çıktısı → bileşen başına bir bayt. Benzerlik yalnızca açıya bakar: en büyük bileşen
 * 127 olacak şekilde ölçeklenir, uzunluk önemsizdir.
 */
export function packVector(vector: Float32Array): Uint8Array<ArrayBuffer> {
  const peak = vector.reduce((max, value) => Math.max(max, Math.abs(value)), 0) || 1;
  const packed = new Int8Array(vector.length);
  vector.forEach((value, i) => {
    packed[i] = Math.round((value / peak) * 127);
  });
  return new Uint8Array(packed.buffer);
}

/** Saklanan özet → arama dizininin sayıları; yoksa ya da fotoğraf okunamadıysa null. */
export function unpackVector(bytes: Uint8Array | null | undefined): number[] | null {
  if (bytes?.length !== VECTOR_SIZE) return null;
  return [...new Int8Array(bytes.buffer, bytes.byteOffset, bytes.length)];
}
