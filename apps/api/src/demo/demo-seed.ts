import { randomUUID } from 'node:crypto';
import { getMarketConfig } from '@argus/config';
import { isMarket, MARKETS, type Market } from '@argus/types';
import { type DynamicModule, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import sharp from 'sharp';
import { PasswordService } from '../auth/password.service.js';
import { loadBenchCorpus } from '../bench/bench-corpus.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { stableId } from '../catalog/seed/stable-id.js';
import { parseArgs } from '../cli.js';
import { ConfigModule } from '../config/config.module.js';
import { parseEnv, type Env } from '../config/env.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { digitalDeliveryOf } from '../digital/digital-codes.service.js';
import { DigitalCrypto } from '../digital/digital-crypto.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter, type Database } from '../infra/database-router.js';
import { InfraModule } from '../infra/infra.module.js';
import { RedisService } from '../infra/redis.service.js';
import { processImage, type ProcessedImage } from '../listings/image-processor.js';
import {
  PHOTO_CACHE_CONTROL,
  photoFiles,
  publicKeyFor,
  variantKey,
} from '../listings/listing-photos.js';
import { PlacesModule } from '../places/places.module.js';
import { PlacesService } from '../places/places.service.js';
import { STAFF_ROLES } from '../staff/staff.guard.js';
import { StorageService } from '../storage/storage.service.js';
import {
  createDemoActivity,
  writeDemoActivity,
  type ActivityCounts,
  type ActivityListing,
} from './demo-activity.js';
import { createDemoConversations, writeDemoConversations } from './demo-conversations.js';
import { DEMO_BUYERS, DEMO_SELLERS, type DemoLocale, type DemoSeller } from './demo-content.js';
import {
  createDemoListings,
  demoOwnListings,
  demoVariantRows,
  type DemoListing,
} from './demo-listings.js';
import {
  loadPhotoLibrary,
  photoPlan,
  writeDemoPhotos,
  writeDemoReviewPhotos,
  type PhotoLibrary,
} from './demo-photos.js';
import { writeDemoDrops } from './demo-drops.js';
import { refreshDemoListings } from './demo-refresh.js';
import { sceneSvg } from './demo-scenes.js';
import { writeDemoCoupons } from './demo-coupons.js';
import { writeDemoMultiBuys } from './demo-multi-buy.js';
import { renderWith, videoListings, writeDemoVideos } from './demo-videos.js';
import { writeStoreBrands } from './demo-stores.js';
import { demoViews, writeDemoViews } from './demo-views.js';
import { writeDemoRequests } from './demo-requests.js';
import { demoIndexPoints, writeDemoIndex } from './demo-index.js';
import { writeDemoTrends } from './demo-trends.js';
import { demoGarage, writeDemoGarage } from './demo-garage.js';
import { demoViewings, writeDemoViewings } from './demo-viewings.js';
import { inChunks } from './in-chunks.js';

/**
 * Deneme sunucusunun örnek verisi (ADR-0109): bir yönetici/satıcı hesabı, uydurma satıcılar ve
 * mağazalar, kendi çizimlerimizle örnek ilanlar ve çevresindeki hareket (tamamlanmış siparişler,
 * yorumlar, sorular, favoriler, takipler, deneme hesabının sohbetleri). Yalnızca `TRIAL_LOGIN_DOMAIN` doluyken çalışır;
 * yeniden çalıştırmak eksikleri tamamlar ve elle değiştirilmemiş örnek ilanları yeniler.
 *   node dist/demo/demo-seed.js --login <ad> --password <şifre> [--market TR] [--photos <klasör>]
 * Ardından `node dist/cli.js search-reindex` çalıştırılır.
 */
const DAY = 86_400_000;
const BATCH = 500;
const UPLOADS = 16;

export interface DemoDeps {
  readonly databases: Pick<DatabaseRouter, 'db'>;
  readonly places: Pick<PlacesService, 'list'>;
  readonly pii: Pick<PiiCrypto, 'hash' | 'encrypt'>;
  readonly digital: Pick<DigitalCrypto, 'encrypt'>;
  readonly passwords: Pick<PasswordService, 'hash'>;
  readonly storage: Pick<StorageService, 'put' | 'delete' | 'fromFile'>;
}

export interface DemoOptions {
  readonly market: Market;
  readonly domain: string;
  readonly login: string;
  readonly password: string;
  readonly now: Date;
  readonly maxPerCategory?: number;
  /** Verilirse çizimler bu fotoğraflarla değiştirilir (ADR-0113). */
  readonly library?: PhotoLibrary;
  /** Verilirse bazı ilanlara fotoğraflarından video yapılır (`library` ile birlikte). */
  readonly ffmpeg?: string;
}

export interface DemoResult extends ActivityCounts {
  readonly users: number;
  readonly listings: number;
  /** Başlığı ve özellikleri yeni üreticiye uydurulan ilan sayısı. */
  readonly refreshed: number;
  readonly photos: number;
  /** Çizimin yerine konan gerçek fotoğraf sayısı. */
  readonly realPhotos: number;
  /** Örnek yorumlara eklenen alıcı fotoğrafı sayısı. */
  readonly reviewPhotos: number;
  /** Fotoğraflardan yapılan örnek video sayısı. */
  readonly videos: number;
  /** Deneme hesabının örnek sohbetleri. */
  readonly conversations: number;
  /** Logosu veya kapağı tamamlanan mağaza sayısı. */
  readonly storeBrands: number;
  /** Eklenen örnek kupon sayısı. */
  readonly coupons: number;
  readonly multiBuys: number;
  /** Eklenen günlük görüntülenme kaydı. */
  readonly views: number;
  /** Fiyatı düşmüş görünen örnek ilan sayısı; günleri her çalıştırmada yenilenir. */
  readonly drops: number;
  /** Emlak endeksinin uydurma haftalık geçmişi (kayıt sayısı). */
  readonly indexPoints: number;
  /** Deneme hesabının garajındaki araç ve ev. */
  readonly garage: number;
  readonly viewings: number;
  /** Eklenen örnek alım ilanı sayısı. */
  readonly requests: number;
}

const demoUserId = (market: Market, handle: string) => stableId(`demo:${market}:user:${handle}`);

/** Hesaplar: girişi açık, telefonu doğrulanmış; mağazalarda onaylı kurumsal profil ve paket. */
async function seedUsers(
  db: Database,
  deps: DemoDeps,
  options: DemoOptions,
  sellers: readonly DemoSeller[],
): Promise<void> {
  const { market, now, domain } = options;
  const config = getMarketConfig(market);
  const locale = config.defaultLocale as DemoLocale;
  const passwordHash = await deps.passwords.hash(options.password);
  const ids = sellers.map((seller) => demoUserId(market, seller.handle));
  const known = new Set(
    (await db.user.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((u) => u.id),
  );
  const missing = sellers.filter((seller) => !known.has(demoUserId(market, seller.handle)));
  for (const seller of missing) {
    const id = demoUserId(market, seller.handle);
    const index = sellers.indexOf(seller);
    const email = `${seller.handle}@${domain}`;
    const phone = `${config.phoneCountryCode}${String(500_000_000 + index)}`;
    const admin = seller.handle === options.login;
    const name = seller.name[locale];
    const taxIdType = config.businessIdTypes[0]!;
    const taxId = String(index).padStart(10, '0');
    await db.user.create({
      data: {
        id,
        market,
        locale,
        emailHash: deps.pii.hash(market, 'email', email),
        emailEnc: deps.pii.encrypt(market, email),
        emailVerifiedAt: now,
        passwordHash,
        phoneHash: deps.pii.hash(market, 'phone', phone),
        phoneEnc: deps.pii.encrypt(market, phone),
        phoneVerifiedAt: now,
        identityVerifiedAt: now,
        legalNameEnc: deps.pii.encrypt(market, name),
        kycLevel: 2,
        type: seller.store ? 'BUSINESS' : 'INDIVIDUAL',
        staffRoles: admin ? [...STAFF_ROLES] : [],
        staffMarkets: admin ? [...MARKETS] : [],
        profile: { create: { displayName: name } },
        subMerchant: { create: { provider: 'dev', providerRef: `dev-sm-${id}`, status: 'ACTIVE' } },
        ...(seller.store && {
          store: { create: { slug: seller.handle, name } },
          storeSubscriptions: {
            create: {
              plan: seller.store.plan,
              startsAt: new Date(now.getTime() - DAY),
              endsAt: new Date(now.getTime() + 365 * DAY),
              renewMonths: 12,
            },
          },
          business: {
            create: {
              taxIdType,
              taxIdHash: deps.pii.hash(market, 'taxId', `${taxIdType}:${taxId}`),
              taxIdEnc: deps.pii.encrypt(market, taxId),
              legalName: name,
              addressLine: '-',
              city: '-',
              documentKeys: [],
              status: 'APPROVED',
              submittedAt: now,
              reviewedAt: now,
            },
          },
        }),
      },
    });
  }
}

/** Çizim başına bir kez işlenir (iki market aynı çizimleri kullanır); dosyalar ilana özeldir (ilan silinince başkasını bozmaz). */
function photoRenderer(): (photo: DemoListing['photos'][number]) => Promise<ProcessedImage> {
  const cache = new Map<string, Promise<ProcessedImage>>();
  return (photo) => {
    const key = `${photo.scene}:${photo.color}:${photo.view}`;
    const existing = cache.get(key);
    if (existing) return existing;
    const svg = Buffer.from(sceneSvg(photo.scene, photo.color, photo.view));
    const image = sharp(svg)
      .png()
      .toBuffer()
      .then((png) => processImage(png));
    cache.set(key, image);
    return image;
  };
}

const render = photoRenderer();

/** Uydurma e-pin kodu; gerçek kodlar gibi şifreli saklanır. */
function demoCode(
  deps: DemoDeps,
  market: Market,
  listing: { readonly id: string; readonly sellerId: string },
) {
  const code = `DEMO-${randomUUID().slice(0, 18).toUpperCase()}`;
  return {
    listingId: listing.id,
    sellerId: listing.sellerId,
    codeEnc: deps.digital.encrypt(market, `code:${listing.id}`, code),
    codeHash: deps.pii.hash(market, 'digitalCode', code),
    hint: code.slice(-4),
    uploadId: stableId(`demo:upload:${listing.id}`),
  };
}

const drawingId = (listingId: string, view: number) => stableId(`demo:photo:${listingId}:${view}`);

/** İlanların çizimlerini depoya yazar; satırlarını döner. */
async function drawPhotos(
  storage: Pick<DemoDeps['storage'], 'put'>,
  market: Market,
  listings: readonly Pick<DemoListing, 'id' | 'photos'>[],
): Promise<Prisma.ListingPhotoCreateManyInput[]> {
  const photos: Prisma.ListingPhotoCreateManyInput[] = [];
  const jobs = listings.flatMap((listing) => listing.photos.map((photo) => ({ listing, photo })));
  await inChunks(jobs, UPLOADS, (chunk) =>
    Promise.all(
      chunk.map(async ({ listing, photo }) => {
        const image = await render(photo);
        const id = drawingId(listing.id, photo.view);
        const publicKey = publicKeyFor(market, listing.id, id);
        for (const variant of image.variants) {
          await storage.put(
            variantKey(publicKey, variant.size),
            variant.body,
            'image/webp',
            PHOTO_CACHE_CONTROL,
          );
        }
        // Algısal özet yazılmaz: aynı çizimi kullanan ilanlar kopya fotoğraf sayılmasın.
        photos.push({
          id,
          listingId: listing.id,
          status: 'READY',
          sortOrder: photo.view,
          publicKey,
          width: image.width,
          height: image.height,
        });
      }),
    ),
  );
  return photos;
}

/**
 * Konusunun fotoğrafı kalmayan örnek ilan çizimine döner: önceki çalıştırmadan kalan, ürüne
 * uymayan fotoğraf durmaz. Kullanıcının fotoğraf yüklediği ilana dokunulmaz. Değişen ilan sayısını döner.
 */
export async function restoreDrawings(
  db: Database,
  storage: Pick<DemoDeps['storage'], 'put' | 'delete'>,
  market: Market,
  listings: readonly Pick<DemoListing, 'id' | 'photos'>[],
): Promise<number> {
  const byId = new Map(listings.map((listing) => [listing.id, listing]));
  const rows = await db.listing.findMany({
    where: { id: { in: [...byId.keys()] }, photos: { none: { dHash: { not: null } } } },
    select: { id: true, photos: { where: { status: 'READY' } } },
  });
  const changes = rows.flatMap(({ id, photos }) => {
    const listing = byId.get(id)!;
    const wanted = new Set(listing.photos.map(({ view }) => drawingId(id, view)));
    const old = photos.filter((photo) => !wanted.has(photo.id));
    return old.length > 0 ? [{ listing, old }] : [];
  });
  await inChunks(changes, BATCH, async (chunk) => {
    const drawings = await drawPhotos(
      storage,
      market,
      chunk.map(({ listing }) => listing),
    );
    const old = chunk.flatMap((change) => change.old);
    await db.$transaction([
      db.listingPhoto.deleteMany({ where: { id: { in: old.map((photo) => photo.id) } } }),
      db.listingPhoto.createMany({ data: drawings, skipDuplicates: true }),
    ]);
    await Promise.all(old.flatMap(photoFiles).map((key) => storage.delete(key)));
  });
  return changes.length;
}

async function seedListings(
  db: Database,
  deps: DemoDeps,
  options: DemoOptions,
  all: readonly DemoListing[],
): Promise<Pick<DemoResult, 'listings' | 'photos'>> {
  const { market, now } = options;
  const config = getMarketConfig(market);
  const existing = new Set<string>();
  await inChunks(all, BATCH, async (chunk) => {
    const rows = await db.listing.findMany({
      where: { id: { in: chunk.map((listing) => listing.id) } },
      select: { id: true },
    });
    for (const row of rows) existing.add(row.id);
  });
  const listings = all.filter((listing) => !existing.has(listing.id));

  // Önce dosyalar: yarıda kesilen yükleme bir sonraki çalıştırmada baştan yapılır.
  const photos = await drawPhotos(deps.storage, market, listings);

  const expiresAt = new Date(now.getTime() + 180 * DAY);
  await inChunks(listings, BATCH, (chunk) => {
    const ids = new Set(chunk.map((listing) => listing.id));
    const codes = chunk.flatMap((listing) =>
      Array.from({ length: listing.codes }, () => demoCode(deps, market, listing)),
    );
    return db.$transaction([
      db.listing.createMany({
        data: chunk.map((listing) => ({
          id: listing.id,
          sellerId: listing.sellerId,
          categoryId: listing.categoryId,
          status: 'ACTIVE' as const,
          title: listing.title,
          description: listing.description,
          originalLocale: config.defaultLocale,
          attributes: listing.attributes as Prisma.InputJsonObject,
          priceMinor: listing.priceMinor,
          currency: config.currency,
          negotiable: listing.negotiable,
          swap: listing.swap,
          delivery: [...listing.delivery],
          safePayment: listing.safePayment,
          stock: listing.stock,
          hasVariants: listing.variants.length > 0,
          placeId: listing.placeId,
          publishedAt: listing.publishedAt,
          expiresAt,
          createdAt: listing.publishedAt,
        })),
      }),
      db.listingPhoto.createMany({ data: photos.filter((photo) => ids.has(photo.listingId)) }),
      db.digitalCode.createMany({ data: codes }),
      db.listingVariant.createMany({
        data: chunk.flatMap(demoVariantRows),
      }),
    ]);
  });
  return { listings: listings.length, photos: photos.length };
}

/** Yayındaki örnek ilanlar, veritabanındaki güncel başlık ve fiyatlarıyla. */
async function activityListings(db: Database, ids: readonly string[]): Promise<ActivityListing[]> {
  const listings: ActivityListing[] = [];
  await inChunks(ids, BATCH, async (chunk) => {
    const rows = await db.listing.findMany({
      where: { id: { in: chunk }, status: 'ACTIVE' },
      select: {
        id: true,
        sellerId: true,
        title: true,
        priceMinor: true,
        attributes: true,
        stock: true,
        publishedAt: true,
        category: { select: { key: true, listingType: true } },
        priceChanges: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
      orderBy: { id: 'asc' },
    });
    for (const row of rows) {
      if (row.priceMinor === null || row.publishedAt === null) continue;
      listings.push({
        id: row.id,
        sellerId: row.sellerId,
        categoryKey: row.category.key,
        title: row.title,
        priceMinor: row.priceMinor,
        savedPriceMinor: row.priceChanges[0]?.oldPriceMinor ?? row.priceMinor,
        delivery: digitalDeliveryOf(row.category.listingType, row.attributes),
        stocked: row.stock !== null,
        publishedAt: row.publishedAt,
      });
    }
  });
  return listings;
}

/** Bir marketin örnek verisi; eklenen kayıt sayılarını döner. */
export async function seedDemo(deps: DemoDeps, options: DemoOptions): Promise<DemoResult> {
  if (!options.domain) {
    throw new Error('Örnek veri yalnızca deneme sunucusunda yüklenir (TRIAL_LOGIN_DOMAIN boş).');
  }
  if (!/^[a-z0-9-]{3,40}$/.test(options.login) || !options.password) {
    throw new Error('--login (küçük harf, rakam, tire) ve --password gerekli.');
  }
  const { market } = options;
  const config = getMarketConfig(market);
  const locale = config.defaultLocale as DemoLocale;
  const db = deps.databases.db(market);
  const owner: DemoSeller = {
    handle: options.login,
    store: { plan: 'retail', sells: ['secondHand.electronics', 'fashion'] },
    name: { tr: 'Deneme Mağazası', bg: 'Пробен магазин' },
  };
  const sellers = [owner, ...DEMO_SELLERS];
  const accounts = [...sellers, ...DEMO_BUYERS];
  await seedUsers(db, deps, options, accounts);
  const owners = sellers
    .filter((seller) => seller.store)
    .map(({ handle }) => ({ id: demoUserId(market, handle), handle }));
  const storeBrands = await writeStoreBrands(db, deps.storage, market, owners, options.library);
  const coupons = await writeDemoCoupons(db, market, owners, options.now);
  const multiBuys = await writeDemoMultiBuys(db, market, owners, options.now);
  const corpus = await loadBenchCorpus(db, deps.places, market, [locale]);
  const generated = createDemoListings({
    corpus,
    market,
    currency: config.currency,
    locale,
    sellers: sellers.map((seller) => ({
      id: demoUserId(market, seller.handle),
      sells: seller.store?.sells ?? [],
    })),
    now: options.now,
    seed: 2_026,
    ...(options.maxPerCategory && { maxPerCategory: options.maxPerCategory }),
  });
  const own = demoOwnListings(generated, demoUserId(market, owner.handle), options.now);
  const listings = [...generated, ...own];
  const written = await seedListings(db, deps, options, listings);
  const refreshed = await refreshDemoListings(db, listings);
  // Uydurma okutma sayısı; sonradan gerçekten okutulan afişin sayısına dokunulmaz.
  await db.listing.updateMany({
    where: { id: { in: own.map((listing) => listing.id) }, posterScans: 0 },
    data: { posterScans: 37 },
  });
  const drops = await writeDemoDrops(db, listings, options.now);
  const indexPoints = await writeDemoIndex(
    db,
    demoIndexPoints({ market, listings, places: corpus.places, now: options.now }),
  );
  const garage = await writeDemoGarage(
    db,
    demoGarage({
      market,
      userId: demoUserId(market, owner.handle),
      listings,
      places: corpus.places,
      now: options.now,
    }),
  );
  const plan = options.library ? photoPlan(listings, options.library) : null;
  const realPhotos = plan ? await writeDemoPhotos(db, deps.storage, market, plan) : 0;
  if (plan) {
    await restoreDrawings(
      db,
      deps.storage,
      market,
      listings.filter((listing) => !plan.has(listing.id)),
    );
  }
  const videos =
    plan && options.ffmpeg
      ? await writeDemoVideos(
          db,
          deps.storage,
          market,
          videoListings(listings, plan),
          plan,
          renderWith(options.ffmpeg),
        )
      : 0;
  const idOf = (seller: DemoSeller) => demoUserId(market, seller.handle);
  const people = accounts.filter((account) => account === owner || !account.store).map(idOf);
  const active = await activityListings(
    db,
    listings.map((listing) => listing.id),
  );
  const views = await writeDemoViews(db, demoViews(active, options.now));
  const activity = createDemoActivity({
    market,
    currency: config.currency,
    locale,
    payments: config.payments,
    parcelMinor: config.shipping.parcelPrices.M,
    listings: active,
    stores: sellers.filter((seller) => seller.store).map(idOf),
    sellers: sellers.filter((seller) => !seller.store).map(idOf),
    people,
    now: options.now,
  });
  const counts = await writeDemoActivity(db, activity, {
    currency: config.currency,
    locale,
    code: (order) => demoCode(deps, market, { id: order.listingId, sellerId: order.sellerId }),
  });
  const reviewPhotos = plan ? await writeDemoReviewPhotos(db, deps.storage, market, plan) : 0;
  const viewings = await writeDemoViewings(
    db,
    deps.pii,
    market,
    demoViewings({
      market,
      ownerId: demoUserId(market, owner.handle),
      visitorId: people.find((id) => id !== demoUserId(market, owner.handle)) ?? people[0]!,
      listings,
      now: options.now,
    }),
  );
  const requests = await writeDemoRequests(db, {
    market,
    locale,
    categories: corpus.categories,
    places: await deps.places.list(market),
    listings: active,
    buyers: DEMO_BUYERS.map(idOf),
    now: options.now,
  });
  const conversations = await writeDemoConversations(
    db,
    market,
    createDemoConversations({
      market,
      locale,
      listings: active,
      ownerId: idOf(owner),
      people,
      now: options.now,
    }),
  );
  return {
    users: accounts.length,
    ...written,
    refreshed,
    realPhotos,
    reviewPhotos,
    videos,
    ...counts,
    conversations,
    storeBrands,
    coupons,
    multiBuys,
    views,
    drops,
    indexPoints,
    garage,
    viewings,
    requests,
  };
}

/* v8 ignore start -- süreç girişi: deneme sunucusunda elle çalıştırılır (runbook). */
@Module({})
class DemoSeedModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: DemoSeedModule,
      imports: [ConfigModule.forRoot(env), InfraModule, CatalogModule, PlacesModule],
      providers: [PasswordService, DigitalCrypto],
    };
  }
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const env = parseEnv({ ...process.env, JOBS_WORKER_ENABLED: 'false' });
  const only = args.market?.toUpperCase();
  if (only !== undefined && !isMarket(only)) throw new Error(`Geçersiz market: ${only}`);
  const app = await NestFactory.createApplicationContext(DemoSeedModule.forRoot(env), {
    logger: ['error', 'warn'],
  });
  try {
    const library = args.photos ? await loadPhotoLibrary(args.photos) : undefined;
    for (const market of only ? [only] : MARKETS) {
      const result = await seedDemo(
        {
          databases: app.get(DatabaseRouter),
          places: app.get(PlacesService),
          pii: app.get(PiiCrypto),
          digital: app.get(DigitalCrypto),
          passwords: app.get(PasswordService),
          storage: app.get(StorageService),
        },
        {
          market,
          domain: env.TRIAL_LOGIN_DOMAIN,
          login: args.login ?? '',
          password: args.password ?? '',
          now: new Date(),
          ...(library && { library, ffmpeg: env.FFMPEG_PATH }),
        },
      );
      const trends = await writeDemoTrends(await app.get(RedisService).ready(), market, new Date());
      console.log(
        `${market}: ${result.users} hesap, +${result.listings} ilan, ${result.refreshed} yenilenen, +${result.photos} çizim, ` +
          `+${result.realPhotos} fotoğraf, +${result.videos} video, ` +
          `+${result.orders} sipariş, +${result.reviews} yorum (+${result.reviewPhotos} fotoğraf), +${result.questions} soru, ` +
          `+${result.favorites} favori, +${result.follows} takip, +${result.conversations} sohbet, +${result.views} görüntülenme günü, ${result.drops} indirim, ${result.indexPoints} endeks kaydı, ${result.garage} garaj kaydı, +${result.viewings} gezme saati, +${result.requests} alım ilanı, ${trends} trend arama`,
      );
    }
  } finally {
    await app.close();
  }
}

if (process.argv[1]?.endsWith('demo-seed.js')) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
/* v8 ignore stop */
