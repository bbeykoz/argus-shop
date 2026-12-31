/** Fotoğrafın satışı zorlaştıran kusurları (göze çarpanlar 7); yalnızca uyarıdır, engellemez. */
export type PhotoIssue = 'small' | 'dark' | 'blurry';

/** Uzun kenarı bundan küçük fotoğraf ilan sayfasında bulanık büyür. */
export const MIN_SIDE = 800;
/** Ölçüm bu uzun kenara küçültülmüş kopyada yapılır; eşikler bu boya göredir. */
export const SAMPLE_SIDE = 640;
/** Ortalama parlaklık (0–255). */
const DARK_BELOW = 35;
/**
 * En net karenin kenar değişimi. 81 örnek fotoğrafta ölçüldü: netler en az 140, belirgin
 * bulanıklaştırılanların %95'i 39'un altında.
 */
const SHARP_FROM = 45;
/** Fotoğraf bu kadar kareye bölünür: sade zemindeki net ürün bulanık sayılmasın. */
const TILES = 4;

/** RGBA pikselden parlaklık. */
export function luma(rgba: ArrayLike<number>): Uint8Array {
  const gray = new Uint8Array(rgba.length / 4);
  for (let i = 0; i < gray.length; i += 1) {
    const at = i * 4;
    gray[i] = Math.round(rgba[at]! * 0.299 + rgba[at + 1]! * 0.587 + rgba[at + 2]! * 0.114);
  }
  return gray;
}

/** En net karenin Laplace varyansı: kenarları belirgin fotoğrafta yüksektir. */
export function sharpness(gray: Uint8Array, width: number, height: number): number {
  let best = 0;
  const tileWidth = Math.floor(width / TILES);
  const tileHeight = Math.floor(height / TILES);
  for (let tile = 0; tile < TILES * TILES; tile += 1) {
    const left = (tile % TILES) * tileWidth;
    const top = Math.floor(tile / TILES) * tileHeight;
    let count = 0;
    let sum = 0;
    let squares = 0;
    for (let y = Math.max(1, top); y < Math.min(height - 1, top + tileHeight); y += 1) {
      for (let x = Math.max(1, left); x < Math.min(width - 1, left + tileWidth); x += 1) {
        const i = y * width + x;
        const edge =
          4 * gray[i]! - gray[i - 1]! - gray[i + 1]! - gray[i - width]! - gray[i + width]!;
        count += 1;
        sum += edge;
        squares += edge * edge;
      }
    }
    if (count > 0) best = Math.max(best, squares / count - (sum / count) ** 2);
  }
  return best;
}

export function photoIssues(input: {
  /** Fotoğrafın kendi boyu. */
  readonly side: number;
  /** Ölçüm kopyası. */
  readonly gray: Uint8Array;
  readonly width: number;
  readonly height: number;
}): PhotoIssue[] {
  const { side, gray, width, height } = input;
  let total = 0;
  for (const value of gray) total += value;
  const dark = gray.length > 0 && total / gray.length < DARK_BELOW;
  return [
    ...(side < MIN_SIDE ? (['small'] as const) : []),
    ...(dark ? (['dark'] as const) : []),
    // Karanlık fotoğrafta kenar da görünmez: tek neden yazılır.
    ...(!dark && sharpness(gray, width, height) < SHARP_FROM ? (['blurry'] as const) : []),
  ];
}
