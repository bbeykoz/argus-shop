import type { Market } from '@argus/types';
import sharp from 'sharp';
import type { Database } from '../infra/database-router.js';
import type { StorageService } from '../storage/storage.service.js';
import type { PhotoLibrary } from './demo-photos.js';

/**
 * Örnek mağazaların logosu ve kapağı (vitrin 1). Logolar kendi çizimimizdir; kapak, fotoğraf klasörü
 * verildiyse mağazanın işine uyan CC0 fotoğraftır, yoksa mağazanın renginde desendir.
 */
export interface StoreBrand {
  /** Logo zemininin iki rengi. */
  readonly colors: readonly [string, string];
  /** 100×100 alanda beyaz çizim. */
  readonly mark: string;
  /** Kapak fotoğrafının konuları; ilk bulunan kullanılır. */
  readonly cover: readonly string[];
}

const line = (d: string, width = 7) =>
  `<path d="${d}" fill="none" stroke="#fff" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const fill = (d: string) => `<path d="${d}" fill="#fff"/>`;

/** Mağaza sahibinin kısa adına (`DemoSeller.handle`) göre. */
export const STORE_BRANDS: Readonly<Record<string, StoreBrand>> = {
  // Dal üstünde üç yaprak.
  akasya: {
    colors: ['#15803d', '#052e16'],
    mark:
      fill('M50 14c16 10 16 30 0 42C34 44 34 24 50 14z') +
      fill('M24 40c14-2 24 8 24 24-16 2-26-8-24-24zM76 40c-14-2-24 8-24 24 16 2 26-8 24-24z') +
      line('M50 56v30', 6),
    cover: ['classic', 'cars'],
  },
  // Pusula iğnesi.
  kuzey: {
    colors: ['#1d4ed8', '#0b1437'],
    mark:
      line('M50 14a36 36 0 1 0 .1 0', 6) +
      fill('M50 24l11 28H39z') +
      '<path d="M50 78L39 52h22z" fill="#fff" opacity=".5"/>',
    cover: ['suv', 'cars'],
  },
  // Kemerli kapı.
  mavikapi: {
    colors: ['#0284c7', '#082f49'],
    mark:
      line('M28 84V46a22 22 0 0 1 44 0v38z') + fill('M59 60a4 4 0 1 0 .1 0') + line('M18 84h64'),
    cover: ['house', 'villa', 'apartment'],
  },
  // Teras basamakları ve güneş.
  teras: {
    colors: ['#c2410c', '#431407'],
    mark: line('M14 82h20V66h20V50h20V34h12') + fill('M32 22a11 11 0 1 0 .1 0'),
    cover: ['villa', 'house', 'interior'],
  },
  // Piksellerden yıldırım.
  piksel: {
    colors: ['#7c3aed', '#1e0b46'],
    mark: fill(
      'M48 14h14v14H48zM34 28h14v14H34zM48 28h14v14H48zM34 42h14v14H34zM48 42h14v14H48zM62 42h14v14H62zM48 56h14v14H48zM34 70h14v14H34z',
    ),
    cover: ['console', 'monitor'],
  },
  // Yükselen seviye çubukları.
  seviye: {
    colors: ['#db2777', '#3b0a24'],
    mark:
      fill('M16 62h14v22H16zM37 48h14v36H37zM58 34h14v50H58z') + line('M16 40l22-16 12 8 28-18', 6),
    cover: ['console', 'laptop'],
  },
  // Rüzgâr.
  lodos: {
    colors: ['#be185d', '#2e0719'],
    mark:
      line('M14 38h46a11 11 0 1 0-11-11') +
      line('M14 54h62a12 12 0 1 1-12 12') +
      line('M14 70h30a9 9 0 1 1-9 9'),
    cover: ['shirt', 'jacket', 'dress'],
  },
  // Fındık.
  findik: {
    colors: ['#a16207', '#2b1703'],
    mark:
      fill('M22 46h56c0 20-12 34-28 42-16-8-28-22-28-42z') +
      line('M18 40c6-14 58-14 64 0') +
      line('M50 28V14', 6),
    cover: ['makeup', 'skincare', 'perfume'],
  },
  // Tenteli dükkân.
  mahalle: {
    colors: ['#dc2626', '#450a0a'],
    mark:
      fill('M20 18h60l8 24a10 10 0 0 1-19 3 10 10 0 0 1-19 0 10 10 0 0 1-19 0 10 10 0 0 1-19-3z') +
      line('M24 58v26h52V58M42 84V66h16v18', 6),
    cover: ['breakfast', 'fruit', 'pasta'],
  },
  // Yıldırım.
  volt: {
    colors: ['#ca8a04', '#27190a'],
    mark: fill('M58 10L24 56h22l-6 34 36-48H52z'),
    cover: ['laptop', 'headphones', 'phone'],
  },
  // Ev ve kalp.
  yuva: {
    colors: ['#0d9488', '#042f2e'],
    mark:
      line('M14 48l36-32 36 32M24 42v42h52V42') +
      fill('M50 74C38 66 36 60 36 56a8 8 0 0 1 14-5 8 8 0 0 1 14 5c0 4-2 10-14 18z'),
    cover: ['interior', 'sofa', 'decor'],
  },
};

/** Giriş hesabının mağazası: hazır logosu olmayanlar da bunu kullanır. */
export const DEFAULT_BRAND: StoreBrand = {
  colors: ['#ea580c', '#1c1917'],
  mark:
    line('M22 34h56l-5 50H27z') + line('M36 34v-6a14 14 0 0 1 28 0v6') + line('M38 56l9 9 16-18'),
  cover: ['shop', 'interior'],
};

const gradient = ([from, to]: StoreBrand['colors']) =>
  `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>`;

export const logoSvg = (brand: StoreBrand): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="320" height="320">${gradient(brand.colors)}<rect width="160" height="160" fill="url(#g)"/><g transform="translate(30 30)">${brand.mark}</g></svg>`;

/** Fotoğraf yoksa: mağazanın renginde zemin, büyük ve soluk logo çizimi. */
export const coverSvg = (brand: StoreBrand): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 480" width="1600" height="480">${gradient(brand.colors)}<rect width="1600" height="480" fill="url(#g)"/><g opacity=".14" transform="translate(1040 -20) scale(5.2)">${brand.mark}</g><g opacity=".08" transform="translate(120 160) scale(3)">${brand.mark}</g></svg>`;

const COVER = { width: 1600, height: 480 } as const;

async function coverImage(brand: StoreBrand, library: PhotoLibrary | undefined): Promise<Buffer> {
  const file = brand.cover.map((subject) => library?.get(subject)?.[0]).find(Boolean);
  const source = file ? sharp(file).rotate() : sharp(Buffer.from(coverSvg(brand)));
  return source
    .resize(COVER.width, COVER.height, { fit: 'cover', position: 'attention' })
    .webp({ quality: 80 })
    .toBuffer();
}

/**
 * Logosu ya da kapağı olmayan örnek mağazaları tamamlar; panelden konmuş görsele dokunmaz. Anahtar
 * mağaza sahibinin kendi klasöründedir: sahibi görseli panelden değiştirince eskisi silinir.
 */
export async function writeStoreBrands(
  db: Pick<Database, 'store'>,
  storage: Pick<StorageService, 'put'>,
  market: Market,
  owners: readonly { readonly id: string; readonly handle: string }[],
  library?: PhotoLibrary,
): Promise<number> {
  const handles = new Map(owners.map((owner) => [owner.id, owner.handle]));
  const stores = await db.store.findMany({
    where: { userId: { in: [...handles.keys()] }, OR: [{ logoKey: null }, { coverKey: null }] },
    select: { userId: true, logoKey: true, coverKey: true },
  });
  for (const store of stores) {
    const brand = STORE_BRANDS[handles.get(store.userId)!] ?? DEFAULT_BRAND;
    const prefix = `stores/${market.toLowerCase()}/${store.userId}/`;
    const data: { logoKey?: string; coverKey?: string } = {};
    if (!store.logoKey) {
      data.logoKey = `${prefix}logo-demo.webp`;
      const logo = await sharp(Buffer.from(logoSvg(brand)))
        .webp({ quality: 90 })
        .toBuffer();
      await storage.put(data.logoKey, logo, 'image/webp');
    }
    if (!store.coverKey) {
      data.coverKey = `${prefix}cover-demo.webp`;
      await storage.put(data.coverKey, await coverImage(brand, library), 'image/webp');
    }
    await db.store.update({ where: { userId: store.userId }, data });
  }
  return stores.length;
}
