import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Market } from '@argus/types';
import sharp from 'sharp';
import { stableId } from '../catalog/seed/stable-id.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Database } from '../infra/database-router.js';
import { processImage, processMessageImage } from '../listings/image-processor.js';
import {
  PHOTO_CACHE_CONTROL,
  photoFiles,
  publicKeyFor,
  variantKey,
} from '../listings/listing-photos.js';
import { reviewPhotoKey } from '../reviews/review-photos.service.js';
import type { StorageService } from '../storage/storage.service.js';
import { byPrefix, type ByPrefix } from './demo-content.js';
import { inChunks } from './in-chunks.js';

/**
 * Örnek ilanlarda çizim yerine gerçek fotoğraf (ADR-0113). Fotoğraflar depoda değildir: CC0
 * lisanslı dosyalar deneme sunucusunda `<klasör>/<konu>/*.jpg` düzeninde durur ve örnek veri
 * `--photos <klasör>` ile çalıştırılınca kullanılır. Konusunun dosyası olmayan ilan çizimle kalır.
 */

/**
 * Kategorinin fotoğraf konuları: dosyası olan ilk konu kullanılır, sonrakiler yedektir.
 * `a+b` karışık kullanılır (ilanlar konuları sırayla alır).
 */
const SUBJECTS_OF: ByPrefix<readonly string[]> = [
  ['vehicles', ['cars']],
  ['vehicles.suv', ['suv']],
  ['vehicles.classic', ['classic']],
  ['vehicles.electric', ['electric', 'cars']],
  ['vehicles.damaged', ['damaged']],
  ['vehicles.vans', ['van']],
  ['vehicles.commercial', ['truck']],
  ['vehicles.motorcycles', ['motorcycle']],
  ['vehicles.atv', ['atv']],
  ['vehicles.utv', ['utv']],
  ['vehicles.marine', ['boat']],
  ['vehicles.air', ['plane']],
  ['vehicles.caravans', ['caravan', 'van']],
  ['machinery', ['machinery']],
  ['parts', ['parts']],
  ['realEstate', ['apartment']],
  ['realEstate.housing', ['apartment+house']],
  ['realEstate.commercial', ['shop+office']],
  ['realEstate.building', ['apartment+office']],
  ['realEstate.land', ['land']],
  ['realEstate.projects', ['projects+apartment']],
  ['realEstate.tourism', ['hotel']],
  ['realEstate.timeshare', ['villa+hotel']],
  ['fashion', ['shirt']],
  ['fashion.women', ['blouse', 'shirt']],
  ['fashion.women.dresses', ['dress']],
  ['fashion.women.bottoms', ['jeans']],
  ['fashion.women.bottoms.skirts', ['skirt', 'dress']],
  ['fashion.women.bottoms.shorts', ['shorts', 'jeans']],
  ['fashion.women.outerwear', ['jacket+coat']],
  ['fashion.women.outerwear.denim', ['jacket']],
  ['fashion.women.sportswear', ['hoodie+tshirt']],
  ['fashion.women.tops.cardigans', ['sweater']],
  ['fashion.women.tops.sweaters', ['sweater']],
  ['fashion.women.tops.sweatshirts', ['hoodie', 'sweater']],
  ['fashion.women.tops.tshirts', ['tshirt', 'shirt']],
  ['fashion.women.underwear', ['underwear']],
  ['fashion.men', ['shirt']],
  ['fashion.men.bottoms', ['jeans']],
  ['fashion.men.bottoms.shorts', ['shorts', 'jeans']],
  ['fashion.men.outerwear', ['jacket+coat']],
  ['fashion.men.outerwear.denim', ['jacket']],
  ['fashion.men.sportswear', ['hoodie+tshirt']],
  ['fashion.men.tops.cardigans', ['sweater']],
  ['fashion.men.tops.sweaters', ['sweater']],
  ['fashion.men.tops.sweatshirts', ['hoodie', 'sweater']],
  ['fashion.men.tops.tshirts', ['tshirt', 'shirt']],
  ['fashion.men.underwear', ['underwear']],
  ['fashion.shoes', ['mensshoes']],
  ['fashion.shoes.men.boots', ['boots']],
  ['fashion.shoes.men.sandals', ['sandals', 'mensshoes']],
  ['fashion.shoes.men.sneakers', ['sneakers']],
  ['fashion.shoes.men.casual', ['sneakers']],
  ['fashion.shoes.women', ['heels', 'sneakers']],
  ['fashion.shoes.women.boots', ['boots']],
  ['fashion.shoes.women.sandals', ['sandals', 'heels', 'sneakers']],
  ['fashion.shoes.women.sneakers', ['sneakers']],
  ['fashion.shoes.women.casual', ['sneakers']],
  ['fashion.bags', ['handbag']],
  ['fashion.bags.bags.backpacks', ['backpack']],
  ['fashion.bags.bags.school', ['backpack']],
  ['fashion.bags.bags.laptop', ['backpack', 'handbag']],
  ['fashion.bags.bags.suitcases', ['suitcase', 'backpack']],
  ['fashion.bags.bags.wallets', ['wallet', 'handbag']],
  ['fashion.bags.accessories', ['belt']],
  ['fashion.bags.accessories.hair', ['jewelry']],
  ['fashion.bags.accessories.jewelry', ['jewelry']],
  ['fashion.bags.accessories.hats', ['hat']],
  ['fashion.bags.accessories.sunglasses', ['sunglasses']],
  ['fashion.bags.accessories.watches', ['watch']],
  ['fashion.kids', ['kidsclothes']],
  ['fashion.kids.girls.shoes', ['kidsshoes', 'sneakers']],
  ['fashion.kids.boys.shoes', ['kidsshoes', 'sneakers']],
  ['fashion.kids.baby', ['babyclothes', 'kidsclothes']],
  ['fashion.kids.baby.strollers', ['stroller']],
  ['fashion.kids.baby.carSeats', ['carseat']],
  ['fashion.kids.feeding', ['babyfeeding']],
  ['fashion.kids.nursery', ['nursery', 'toys']],
  ['fashion.kids.nursery.cribs', ['crib']],
  ['fashion.kids.nursery.carriers', ['carrier']],
  ['cosmetics', ['skincare']],
  ['cosmetics.fragrance', ['perfume']],
  ['cosmetics.hair', ['shampoo']],
  ['cosmetics.makeup', ['makeup']],
  ['cosmetics.makeup.lips', ['lipstick']],
  ['cosmetics.makeup.nails', ['nail', 'makeup']],
  ['cosmetics.personalCare', ['hygiene', 'shampoo']],
  ['cosmetics.shaving', ['shaving']],
  ['supermarket', ['pasta']],
  ['supermarket.babyCare', ['babyfeeding', 'shampoo']],
  ['supermarket.babyCare.diapers', ['diapers', 'babyclothes']],
  ['supermarket.cleaning', ['laundry']],
  ['supermarket.cleaning.paper', ['paper', 'laundry']],
  ['supermarket.drinks', ['drinks']],
  ['supermarket.food', ['pasta']],
  ['supermarket.food.breakfast', ['breakfast']],
  ['supermarket.food.oils', ['oil']],
  ['supermarket.food.canned', ['fruit']],
  ['supermarket.pets', ['petfood']],
  ['supermarket.pets.catFood', ['catfood', 'cat']],
  ['supermarket.pets.dogFood', ['dogfood', 'dog']],
  ['supermarket.pets.litter', ['cat']],
  ['supermarket.snacks', ['snacks']],
  ['secondHand.electronics', ['appliance']],
  ['secondHand.electronics.phones', ['phone']],
  ['secondHand.electronics.tablets', ['tablet']],
  ['secondHand.electronics.computers', ['laptop']],
  ['secondHand.electronics.printers', ['printer']],
  ['secondHand.electronics.monitors', ['monitor']],
  ['secondHand.electronics.tv', ['tv', 'monitor']],
  ['secondHand.electronics.audio', ['headphones']],
  ['secondHand.electronics.cameras', ['camera']],
  ['secondHand.electronics.consoles', ['console']],
  ['secondHand.electronics.gaming', ['console']],
  ['secondHand.electronics.wearables', ['smartwatch']],
  ['secondHand.electronics.accessories', ['cable']],
  ['secondHand.electronics.accessories.cases', ['phone']],
  ['secondHand.electronics.accessories.input', ['keyboard', 'monitor']],
  ['secondHand.electronics.climate.airConditioners', ['aircon']],
  ['secondHand.electronics.climate.fans', ['fan']],
  ['secondHand.electronics.climate.heaters', ['heater']],
  ['secondHand.electronics.smallAppliances.blenders', ['blender']],
  ['secondHand.electronics.smallAppliances.coffee', ['coffee']],
  ['secondHand.electronics.smallAppliances.fryers', ['fryer']],
  ['secondHand.electronics.smallAppliances.irons', ['iron']],
  ['secondHand.electronics.smallAppliances.vacuums', ['vacuum']],
  ['secondHand.electronics.personalCare', ['shaver']],
  ['secondHand.electronics.personalCare.epilators', ['epilator']],
  ['secondHand.electronics.personalCare.hairDryers', ['hairdryer']],
  ['secondHand.electronics.personalCare.stylers', ['styler', 'hairdryer']],
  ['secondHand.home', ['decor']],
  ['secondHand.home.appliances', ['appliance']],
  ['secondHand.home.furniture', ['sofa+chair+table']],
  ['secondHand.home.garden', ['garden']],
  ['secondHand.home.kitchen', ['cookware']],
  ['secondHand.home.tableware', ['tableware']],
  ['secondHand.home.tableware.cookware', ['cookware']],
  ['secondHand.home.lighting', ['lamp']],
  ['secondHand.home.textiles', ['bedding']],
  ['secondHand.home.textiles.blankets', ['blanket', 'bedding']],
  ['secondHand.home.textiles.carpets', ['carpet']],
  ['secondHand.home.textiles.curtains', ['curtain']],
  ['secondHand.home.textiles.pillows', ['pillow', 'bedding']],
  ['secondHand.home.textiles.towels', ['towel']],
  ['secondHand.home.diy', ['tools']],
  ['secondHand.home.diy.paint', ['services', 'tools']],
  ['secondHand.home.household', ['laundry']],
  ['secondHand.home.household.bathroom', ['hygiene']],
  ['secondHand.home.household.laundry', ['basket']],
  ['secondHand.home.household.organizers', ['basket']],
  ['secondHand.hobby', ['sports']],
  ['secondHand.hobby.art', ['art']],
  ['secondHand.hobby.art.knitting', ['sweater']],
  ['secondHand.hobby.bikes', ['bicycle']],
  ['secondHand.hobby.boardGames', ['boardgame']],
  ['secondHand.hobby.books', ['books']],
  ['secondHand.hobby.bookTypes', ['books']],
  ['secondHand.hobby.bookTypes.children', ['kidsbook', 'books']],
  ['secondHand.hobby.collectibles', ['collectible']],
  ['secondHand.hobby.gifts', ['gift']],
  ['secondHand.hobby.party', ['gift']],
  ['secondHand.hobby.instruments', ['guitar+instrument']],
  ['secondHand.hobby.stationery', ['stationery']],
  ['secondHand.hobby.toys', ['toys']],
  ['secondHand.hobby.toyTypes', ['toys']],
  ['secondHand.hobby.toyTypes.building', ['blocks']],
  ['secondHand.hobby.toyTypes.dolls', ['dolls']],
  ['secondHand.hobby.toyTypes.plush', ['plush']],
  ['secondHand.hobby.toyTypes.vehicles', ['toycar']],
  ['animals', ['dog+cat+pets']],
  ['services', ['services+tools']],
  ['lessons', ['lessons']],
  ['jobs', ['jobs']],
];

/** Öbür fotoğrafları ayrı konudan gelen kategoriler: konutun içi ve mutfağı. */
const ROOMS_OF: ByPrefix<readonly string[]> = [
  ['realEstate.housing', ['interior', 'kitchenroom']],
  ['realEstate.projects', ['interior', 'kitchenroom']],
  ['realEstate.timeshare', ['interior', 'kitchenroom']],
  ['realEstate.tourism', ['interior', 'kitchenroom']],
];

export const photoSubjects = (key: string): readonly string[] => byPrefix(SUBJECTS_OF, key) ?? [];

/** Konu → dosya yolları. */
export type PhotoLibrary = ReadonlyMap<string, readonly string[]>;

export async function loadPhotoLibrary(dir: string): Promise<PhotoLibrary> {
  const library = new Map<string, readonly string[]>();
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const files = (await readdir(join(dir, entry.name))).filter((f) => /\.(jpe?g|png)$/i.test(f));
    if (files.length > 0) {
      library.set(
        entry.name,
        files.sort().map((file) => join(dir, entry.name, file)),
      );
    }
  }
  return library;
}

export interface PlannedPhoto {
  readonly file: string;
  /** 0: fotoğrafın tamamı; 1 ve 2: aynı fotoğraftan yakın plan. */
  readonly crop: 0 | 1 | 2;
}

/**
 * Her ilanın fotoğrafları. Konunun dosyaları sırayla dağıtılır: yan yana duran ilanlar aynı
 * fotoğrafı almaz; dosya ikinci kez dağıtılınca kapak onun yakın planıdır. Aynı ilan listesi ve dosyalar hep aynı planı verir.
 */
export function photoPlan(
  listings: readonly {
    readonly id: string;
    readonly categoryKey: string;
    /** Aracın kendi klasörü; varsa ortak konulara bakılmaz. */
    readonly subject?: string;
    readonly photos: readonly unknown[];
  }[],
  library: PhotoLibrary,
): Map<string, PlannedPhoto[]> {
  const turns = new Map<string, number>();
  const next = (
    subjects: readonly string[],
  ): { readonly file: string; readonly round: number } | undefined => {
    const known = subjects
      .map((subject) => subject.split('+').filter((part) => library.has(part)))
      .find((parts) => parts.length > 0);
    if (!known) return undefined;
    const pool = known.join('+');
    const turn = turns.get(pool) ?? 0;
    turns.set(pool, turn + 1);
    const files = library.get(known[turn % known.length]!)!;
    const at = Math.floor(turn / known.length);
    return { file: files[at % files.length]!, round: Math.floor(at / files.length) };
  };
  const plan = new Map<string, PlannedPhoto[]>();
  for (const listing of listings) {
    const own = listing.subject === undefined ? undefined : library.get(listing.subject);
    if (own?.[0]) {
      const [first] = own;
      plan.set(
        listing.id,
        listing.photos
          .slice(0, 3)
          .map((_, view): PlannedPhoto =>
            own[view] ? { file: own[view], crop: 0 } : { file: first, crop: view as 0 | 1 | 2 },
          ),
      );
      continue;
    }
    const cover = next(photoSubjects(listing.categoryKey));
    if (!cover) continue;
    const { file, round } = cover;
    const rooms = byPrefix(ROOMS_OF, listing.categoryKey);
    plan.set(
      listing.id,
      listing.photos.slice(0, 3).map((_, view): PlannedPhoto => {
        const room = view > 0 && rooms ? next(rooms.slice(view - 1, view)) : undefined;
        return room
          ? { file: room.file, crop: 0 }
          : { file, crop: ((view + round) % CROPS.length) as 0 | 1 | 2 };
      }),
    );
  }
  return plan;
}

/** Yakın planın kestiği alan: genişlik ve yüksekliğin payı. */
const CROPS = [
  { left: 0, top: 0, size: 1 },
  { left: 0.2, top: 0.2, size: 0.6 },
  { left: 0.08, top: 0.3, size: 0.62 },
] as const;

export async function readPhoto({ file, crop }: PlannedPhoto): Promise<Uint8Array> {
  const source = await readFile(file);
  if (crop === 0) return source;
  // Önce EXIF yönü uygulanır; kırpma yön bilgisini düşürür.
  const image = sharp(await sharp(source).rotate().toBuffer());
  const { width = 0, height = 0 } = await image.metadata();
  const { left, top, size } = CROPS[crop];
  return image
    .extract({
      left: Math.floor(width * left),
      top: Math.floor(height * top),
      width: Math.floor(width * size),
      height: Math.floor(height * size),
    })
    .toBuffer();
}

const photoId = (listingId: string, view: number, { file, crop }: PlannedPhoto) =>
  stableId(`demo:cc0:${listingId}:${view}:${file.split('/').slice(-2).join('/')}:${crop}`);

/**
 * Örnek ilanların çizimlerini (ve önceki seçimin fotoğraflarını) plandaki fotoğraflarla değiştirir;
 * planı zaten uygulanmış ilana dokunmaz. Örnek fotoğrafın algısal özeti yoktur, kullanıcının
 * yüklediğinin vardır: böyle fotoğrafı olan ilan sahibinindir, olduğu gibi kalır. Eklenen fotoğraf sayısını döner.
 */
export async function writeDemoPhotos(
  db: Database,
  storage: Pick<StorageService, 'put' | 'delete'>,
  market: Market,
  plan: ReadonlyMap<string, readonly PlannedPhoto[]>,
): Promise<number> {
  const listings = await db.listing.findMany({
    where: { id: { in: [...plan.keys()] }, photos: { none: { dHash: { not: null } } } },
    select: { id: true, photos: { where: { status: 'READY' } } },
    orderBy: { id: 'asc' },
  });
  const changes = listings.flatMap(({ id, photos }) => {
    const wanted = plan.get(id)!.map((photo, view) => ({
      photo,
      view,
      id: photoId(id, view, photo),
      listingId: id,
    }));
    const ids = new Set(wanted.map((photo) => photo.id));
    const same = photos.length === ids.size && photos.every((photo) => ids.has(photo.id));
    return same ? [] : [{ wanted, old: photos.filter((photo) => !ids.has(photo.id)) }];
  });

  // Aynı dosya bir kez işlenir, onu kullanan bütün ilanlara yazılır.
  type Wanted = (typeof changes)[number]['wanted'][number];
  const groups = new Map<string, Wanted[]>();
  for (const wanted of changes.flatMap((change) => change.wanted)) {
    const key = `${wanted.photo.file}:${wanted.photo.crop}`;
    groups.set(key, [...(groups.get(key) ?? []), wanted]);
  }
  const rows = new Map<string, Prisma.ListingPhotoCreateManyInput>();
  await inChunks([...groups.values()], 3, (chunk) =>
    Promise.all(
      chunk.map(async (group) => {
        const image = await processImage(await readPhoto(group[0]!.photo));
        for (const { id, listingId, view } of group) {
          const publicKey = publicKeyFor(market, listingId, id);
          await Promise.all(
            image.variants.map((variant) =>
              storage.put(
                variantKey(publicKey, variant.size),
                variant.body,
                'image/webp',
                PHOTO_CACHE_CONTROL,
              ),
            ),
          );
          rows.set(id, {
            id,
            listingId,
            status: 'READY',
            sortOrder: view,
            publicKey,
            width: image.width,
            height: image.height,
          });
        }
      }),
    ),
  );

  await inChunks(changes, 200, async (chunk) => {
    const old = chunk.flatMap((change) => change.old);
    await db.$transaction([
      db.listingPhoto.deleteMany({ where: { id: { in: old.map((photo) => photo.id) } } }),
      db.listingPhoto.createMany({
        data: chunk.flatMap((change) => change.wanted.map((photo) => rows.get(photo.id)!)),
        skipDuplicates: true,
      }),
    ]);
    await Promise.all(old.flatMap(photoFiles).map((key) => storage.delete(key)));
  });
  return rows.size;
}

/** Fotoğraflı örnek yorum sayısı (market başına). */
const REVIEWS_WITH_PHOTOS = 60;

/**
 * Örnek yorumlara alıcı fotoğrafı (ADR-0137): satın alınan ürünün fotoğrafından yakın plan.
 * Yalnızca kargolanan üründe ve 4–5 yıldızlı yorumda; fotoğrafı olan yoruma dokunmaz. Eklenen
 * fotoğraf sayısını döner.
 */
export async function writeDemoReviewPhotos(
  db: Database,
  storage: Pick<StorageService, 'put'>,
  market: Market,
  plan: ReadonlyMap<string, readonly PlannedPhoto[]>,
): Promise<number> {
  const reviews = await db.review.findMany({
    where: {
      rating: { gte: 4 },
      order: { fulfillment: 'SHIPPING', listingId: { in: [...plan.keys()] } },
    },
    select: { id: true, order: { select: { id: true, listingId: true } }, photos: { take: 1 } },
    orderBy: { id: 'asc' },
    take: REVIEWS_WITH_PHOTOS,
  });
  const wanted = reviews
    .filter((review) => review.photos.length === 0)
    .flatMap(({ id: reviewId, order }, index) => {
      const file = plan.get(order.listingId)?.[0]?.file;
      if (!file) return [];
      // Her üç yorumdan birinde iki fotoğraf.
      return (index % 3 === 0 ? ([1, 2] as const) : ([1] as const)).map((crop, sortOrder) => ({
        id: stableId(`demo:review-photo:${reviewId}:${sortOrder}`),
        reviewId,
        orderId: order.id,
        sortOrder,
        photo: { file, crop },
      }));
    });
  await inChunks(wanted, 3, async (chunk) => {
    const rows = await Promise.all(
      chunk.map(async ({ id, reviewId, orderId, sortOrder, photo }) => {
        const image = await processMessageImage(await readPhoto(photo));
        const publicKey = reviewPhotoKey(market, orderId, id);
        await Promise.all(
          image.variants.map((variant) =>
            storage.put(
              variantKey(publicKey, variant.size),
              variant.body,
              'image/webp',
              PHOTO_CACHE_CONTROL,
            ),
          ),
        );
        return { id, reviewId, sortOrder, publicKey, width: image.width, height: image.height };
      }),
    );
    await db.reviewPhoto.createMany({ data: rows, skipDuplicates: true });
  });
  return wanted.length;
}
