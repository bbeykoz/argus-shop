import { describe, expect, it } from 'vitest';
import { luma, photoIssues, sharpness } from './photo-quality';

const WIDTH = 160;
const HEIGHT = 120;
const picture = (value: (x: number, y: number) => number) =>
  Uint8Array.from({ length: WIDTH * HEIGHT }, (_, i) => value(i % WIDTH, Math.floor(i / WIDTH)));
const issues = (gray: Uint8Array, side = 1600) =>
  photoIssues({ side, gray, width: WIDTH, height: HEIGHT });

const checks = picture((x, y) => (((x >> 2) + (y >> 2)) % 2 ? 200 : 90));
const soft = picture((x) => 60 + x);

describe('photoIssues', () => {
  it('net ve aydınlık fotoğrafta kusur yok', () => {
    expect(issues(checks)).toEqual([]);
  });

  it('kenarı olmayan fotoğraf bulanıktır', () => {
    expect(issues(soft)).toEqual(['blurry']);
  });

  it('sade zemindeki küçük net ürün bulanık sayılmaz', () => {
    const product = picture((x, y) => (x < 40 && y < 30 && (x >> 1) % 2 ? 40 : 230));
    expect(issues(product)).toEqual([]);
  });

  it('karanlık fotoğrafta yalnızca karanlık yazılır; küçük fotoğraf ayrıca', () => {
    expect(issues(picture(() => 12))).toEqual(['dark']);
    expect(issues(checks, 500)).toEqual(['small']);
  });
});

it('luma: renkten parlaklık', () => {
  expect([...luma([255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255])]).toEqual([255, 0, 76]);
});

it('sharpness: çok küçük kopyada hata vermez', () => {
  expect(sharpness(new Uint8Array(4), 2, 2)).toBe(0);
});
