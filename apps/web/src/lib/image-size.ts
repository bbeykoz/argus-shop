/** İstemcide sıkıştırmanın en uzun kenarı: sunucunun en büyük boyutundan (1600) büyük. */
export const MAX_UPLOAD_SIDE = 2560;

/** Oranı koruyarak en uzun kenarı `max` olacak şekilde küçültür; büyütmez. */
export function fitWithin(
  width: number,
  height: number,
  max = MAX_UPLOAD_SIDE,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= max) return { width, height };
  const scale = max / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** iPhone fotoğrafları: tür bilgisi boş gelebilir, uzantıya da bakılır. */
export function isHeic(name: string, type: string): boolean {
  return /^image\/hei[cf](-sequence)?$/i.test(type) || /\.(heic|heif)$/i.test(name);
}

/** Dönüştürülen dosyanın adı: uzantı `.jpg` olur. */
export function jpegName(name: string): string {
  const base = name.replace(/\.[^./\\]*$/, '') || 'photo';
  return `${base}.jpg`;
}
