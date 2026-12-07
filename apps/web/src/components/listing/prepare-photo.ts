import { fitWithin, isHeic, jpegName } from '../../lib/image-size';

/** Sunucuya giden en büyük dosya (Server Action gövde sınırının altında). */
const MAX_BYTES = 10 * 1024 * 1024;

async function decode(file: File): Promise<ImageBitmap> {
  try {
    // EXIF yönü uygulanır; Safari HEIC'i de kendisi çözer.
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (error) {
    if (!isHeic(file.name, file.type)) throw error;
    // Diğer tarayıcılarda HEIC çözücüsü (WASM, ~3 MB) yalnızca gerektiğinde yüklenir.
    const { heicTo } = await import('heic-to/next');
    return heicTo({ blob: file, type: 'bitmap' });
  }
}

function encode(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('encode'))),
      'image/jpeg',
      quality,
    ),
  );
}

/**
 * Fotoğrafı yüklemeye hazırlar: HEIC dönüştürülür, en uzun kenar 2560 piksele indirilir ve JPEG
 * olarak yeniden kodlanır. Yeniden kodlama EXIF'i (GPS konumu dahil) siler; sunucu da ayrıca
 * siler (ADR-0013).
 */
export async function preparePhoto(file: File): Promise<File> {
  const bitmap = await decode(file);
  const { width, height } = fitWithin(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('canvas');
  // Saydam PNG'ler JPEG'de siyah olmasın.
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  let blob = await encode(canvas, 0.85);
  if (blob.size > MAX_BYTES) blob = await encode(canvas, 0.7);
  if (blob.size > MAX_BYTES) throw new Error('too-large');
  return new File([blob], jpegName(file.name), { type: 'image/jpeg' });
}
