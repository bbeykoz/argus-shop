import sharp from 'sharp';
import {
  INPUT_SIDE,
  packVector,
  PhotoUnreadable,
  toModelInput,
  unpackVector,
  VECTOR_SIZE,
} from './photo-vector.js';

const plain = (background: string, width = 400, height = 300, channels: 3 | 4 = 3) =>
  sharp({ create: { width, height, channels, background } });

const SIZE = INPUT_SIDE * INPUT_SIDE;
/** Kanalın ortadaki pikseli. */
const middle = (input: Float32Array, channel: number) => input[channel * SIZE + SIZE / 2]!;

describe('toModelInput', () => {
  it('üç kanalı ayrı ayrı, modelin ölçeğiyle verir', async () => {
    const input = await toModelInput(await plain('#ff0000').png().toBuffer());
    expect(input).toHaveLength(3 * SIZE);
    expect(middle(input, 0)).toBeCloseTo((1 - 0.485) / 0.229, 4);
    expect(middle(input, 1)).toBeCloseTo(-0.456 / 0.224, 4);
    expect(middle(input, 2)).toBeCloseTo(-0.406 / 0.225, 4);
  });

  it('gri ve saydam görsel de okunur; saydam zemin beyazdır', async () => {
    const grey = await plain('#808080').greyscale().png().toBuffer();
    expect(await toModelInput(grey)).toHaveLength(3 * SIZE);
    const clear = await plain('#00000000', 300, 300, 4).png().toBuffer();
    expect(middle(await toModelInput(clear), 0)).toBeCloseTo((1 - 0.485) / 0.229, 4);
  });

  it('görsel olmayan dosyada PhotoUnreadable', async () => {
    await expect(toModelInput(Buffer.from('merhaba'))).rejects.toBeInstanceOf(PhotoUnreadable);
  });
});

describe('packVector / unpackVector', () => {
  it('yönü korur, uzunluğu önemsemez', () => {
    const vector = Float32Array.from({ length: VECTOR_SIZE }, (_, i) => Math.sin(i));
    const packed = packVector(vector);
    expect(packed).toHaveLength(VECTOR_SIZE);
    expect(packVector(vector.map((v) => v * 7))).toEqual(packed);
    const back = unpackVector(packed)!;
    expect(Math.max(...back.map(Math.abs))).toBe(127);
    const dot = back.reduce((sum, v, i) => sum + v * vector[i]!, 0);
    const length = (values: ArrayLike<number>) => Math.hypot(...Array.from(values));
    expect(dot / (length(back) * length(vector))).toBeGreaterThan(0.999);
  });

  it('sıfır özet bölme hatası vermez; eksik ve boş değer null', () => {
    expect(unpackVector(packVector(new Float32Array(VECTOR_SIZE)))).toHaveLength(VECTOR_SIZE);
    expect(unpackVector(null)).toBeNull();
    expect(unpackVector(undefined)).toBeNull();
    expect(unpackVector(new Uint8Array(0))).toBeNull();
  });
});
