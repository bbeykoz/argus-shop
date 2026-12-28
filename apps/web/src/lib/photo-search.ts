/** Fotoğrafla arama (rakip 3c, ADR-0124): tarayıcıda küçültme ve aranan fotoğrafın önizlemesi. */

/** Aranan fotoğrafın uzun kenarı: model 224 piksele bakar, fazlası yalnızca bekletir. */
export const SEARCH_SIDE = 640;
const PREVIEW_SIDE = 160;
const JPEG_QUALITY = 0.85;

/** En boy oranını koruyarak uzun kenarı `max` yapar; küçük görsel büyütülmez. */
export function fitWithin(width: number, height: number, max: number) {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Panodaki ya da bırakılan dosyalar arasındaki ilk görsel. */
export function firstImage(files: Iterable<File> | null | undefined): File | null {
  for (const file of files ?? []) if (file.type.startsWith('image/')) return file;
  return null;
}

function draw(image: ImageBitmap, side: number): HTMLCanvasElement {
  const { width, height } = fitWithin(image.width, image.height, side);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  // Saydam görsel siyah zeminle gitmesin.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  return canvas;
}

export interface PreparedPhoto {
  readonly body: Blob;
  /** Küçük önizleme (data adresi); yalnızca bu tarayıcı sekmesinde durur. */
  readonly preview: string;
}

/** Fotoğrafı göndermeden küçültür; tarayıcının açamadığı biçimde null. */
export async function preparePhoto(file: File): Promise<PreparedPhoto | null> {
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return null;
  }
  try {
    const canvas = draw(image, SEARCH_SIDE);
    const body = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY),
    );
    return body
      ? { body, preview: draw(image, PREVIEW_SIDE).toDataURL('image/jpeg', JPEG_QUALITY) }
      : null;
  } finally {
    image.close();
  }
}

/** Yalnızca son aramanın önizlemesi tutulur. */
const PREVIEW_KEY = 'argus-photo-search';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Sekmenin deposu; tarayıcı erişimi kapattıysa null. */
export function tabStore(): Store | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function rememberPreview(store: Store | null, id: string, preview: string): void {
  try {
    store?.setItem(PREVIEW_KEY, JSON.stringify({ id, preview }));
  } catch {
    // Depo doluysa sonuç sayfası önizlemesiz açılır.
  }
}

export function readPreview(store: Store | null, id: string): string | null {
  try {
    const saved = JSON.parse(store?.getItem(PREVIEW_KEY) ?? 'null') as {
      id?: unknown;
      preview?: unknown;
    } | null;
    return saved?.id === id &&
      typeof saved.preview === 'string' &&
      saved.preview.startsWith('data:image/jpeg;base64,')
      ? saved.preview
      : null;
  } catch {
    return null;
  }
}
