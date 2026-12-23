import { describe, expect, it } from 'vitest';
import { fitWithin, isHeic, jpegName } from './image-size';

describe('fotoğraf hazırlığı', () => {
  it('oranı koruyarak küçültür, büyütmez', () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 2560, height: 1920 });
    expect(fitWithin(1000, 3000, 1500)).toEqual({ width: 500, height: 1500 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(10_000, 1, 100)).toEqual({ width: 100, height: 1 });
  });

  it('HEIC tanıma ve dosya adı', () => {
    expect(isHeic('IMG_1.HEIC', '')).toBe(true);
    expect(isHeic('x', 'image/heif')).toBe(true);
    expect(isHeic('x.jpg', 'image/jpeg')).toBe(false);
    expect(jpegName('IMG_1.HEIC')).toBe('IMG_1.jpg');
    expect(jpegName('photo')).toBe('photo.jpg');
    expect(jpegName('.heic')).toBe('photo.jpg');
  });
});
