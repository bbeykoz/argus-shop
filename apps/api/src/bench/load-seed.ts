import { getMarketConfig } from '@argus/config';
import { encodeId, type Market } from '@argus/types';
import { type DynamicModule, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { PasswordService } from '../auth/password.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { parseArgs } from '../cli.js';
import { ConfigModule } from '../config/config.module.js';
import { parseEnv, type Env } from '../config/env.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { DatabaseRouter, type Database } from '../infra/database-router.js';
import { InfraModule } from '../infra/infra.module.js';
import { PlacesModule } from '../places/places.module.js';
import { PlacesService } from '../places/places.service.js';
import { loadBenchCorpus } from './bench-corpus.js';
import { benchId, createGenerator, seededRandom } from './bench-generator.js';

/**
 * Yük testi verisi (Faz 9g-2, ADR-0078): sentetik kullanıcı, ilan, sohbet, bildirim, favori ve
 * sipariş. Yalnızca adında `bench` geçen veritabanına yazar; canlı ve geliştirme verisine
 * dokunmaz. Aynı tohumla yeniden çalıştırmak eksikleri tamamlar (aynı kimlikler).
 */

/** Kimlik aralıkları: her tablo kendi bloğunda, `benchId` önekiyle. */
const ID_BASE = {
  user: 10_000_000,
  conversation: 20_000_000,
  message: 30_000_000,
  notification: 40_000_000,
  favorite: 50_000_000,
  order: 60_000_000,
} as const;

export interface SeedPlan {
  readonly users: number;
  /** İlk `loadUsers` kullanıcı k6'nın giriş yaptığı alıcılardır (sohbet, bildirim, sipariş). */
  readonly loadUsers: number;
  readonly listings: number;
  readonly conversationsPerUser: number;
  readonly messagesPerConversation: number;
  readonly notificationsPerUser: number;
  readonly favoritesPerUser: number;
  readonly ordersPerUser: number;
}

export const DEFAULT_PLAN: SeedPlan = {
  users: 20_000,
  loadUsers: 2_000,
  listings: 100_000,
  conversationsPerUser: 10,
  messagesPerConversation: 6,
  notificationsPerUser: 30,
  favoritesPerUser: 20,
  ordersPerUser: 5,
};

/** Bağlantı adresindeki veritabanı adı; adında `bench` yoksa araç çalışmaz. */
export function assertBenchDatabase(url: string): string {
  const name = decodeURIComponent(new URL(url).pathname.slice(1));
  if (!/bench/i.test(name)) {
    throw new Error(`Veritabanı adı "bench" içermeli (canlı veri korunur): "${name}"`);
  }
  return name;
}

/** k6 betiği de aynı kuralla üretir (infra/k6/lib/config.js). */
export const benchEmail = (market: Market, n: number) =>
  `load-${market.toLowerCase()}-${n}@bench.argus.test`;

export const benchUserId = (n: number) => benchId(ID_BASE.user + n);

export interface Relations {
  readonly conversations: {
    id: string;
    listingId: string;
    sellerId: string;
    buyerId: string;
    lastMessageAt: Date;
    lastPreview: string;
  }[];
  readonly messages: {
    id: string;
    conversationId: string;
    side: 'SELLER' | 'BUYER';
    kind: 'TEXT';
    body: string;
    createdAt: Date;
  }[];
}

/** Listeleme maliyeti sohbet başına değil kullanıcı başına ölçülsün: alıcı yük kullanıcısıdır. */
export function relationsFor(
  plan: SeedPlan,
  listingSeller: (n: number) => string,
  buyer: number,
  now: Date,
  random: () => number,
): Relations {
  const conversations: Relations['conversations'] = [];
  const messages: Relations['messages'] = [];
  const buyerId = benchUserId(buyer);
  const used = new Set<number>();
  for (let c = 0; c < plan.conversationsPerUser; c += 1) {
    let listing = Math.floor(random() * plan.listings);
    let tried = 0;
    // Aynı ilan için ikinci sohbet açılamaz (benzersiz anahtar); kendi ilanı da olmaz.
    while (used.has(listing) || listingSeller(listing) === buyerId) {
      listing = (listing + 1) % plan.listings;
      tried += 1;
      if (tried >= plan.listings) return { conversations, messages };
    }
    used.add(listing);
    const index = buyer * plan.conversationsPerUser + c;
    const id = benchId(ID_BASE.conversation + index);
    const start = now.getTime() - random() * 30 * 86_400_000;
    let last = start;
    let preview = '';
    for (let m = 0; m < plan.messagesPerConversation; m += 1) {
      last = start + m * 600_000;
      preview = `Merhaba, ilan hâlâ satılık mı? (${m + 1})`;
      messages.push({
        id: benchId(ID_BASE.message + index * plan.messagesPerConversation + m),
        conversationId: id,
        side: m % 2 === 0 ? 'BUYER' : 'SELLER',
        kind: 'TEXT',
        body: preview,
        createdAt: new Date(last),
      });
    }
    conversations.push({
      id,
      listingId: benchId(listing),
      sellerId: listingSeller(listing),
      buyerId,
      lastMessageAt: new Date(last),
      lastPreview: preview,
    });
  }
  return { conversations, messages };
}

/* v8 ignore start -- süreç girişi: yük testi yığınına karşı elle çalıştırılır (ADR-0078). */
@Module({})
class LoadSeedModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: LoadSeedModule,
      imports: [ConfigModule.forRoot(env), InfraModule, CatalogModule, PlacesModule],
      providers: [PasswordService],
    };
  }
}

const BATCH = 5_000;

async function inBatches<T>(rows: readonly T[], write: (chunk: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += BATCH) await write(rows.slice(i, i + BATCH));
}

async function seedMarket(
  db: Database,
  places: PlacesService,
  pii: PiiCrypto,
  passwordHash: string,
  market: Market,
  plan: SeedPlan,
  seed: number,
): Promise<void> {
  const config = getMarketConfig(market);
  const locale = config.defaultLocale;
  const now = new Date();
  const started = Date.now();
  const elapsed = () => `${((Date.now() - started) / 1000).toFixed(0)} sn`;

  const users = Array.from({ length: plan.users }, (_, n) => n);
  await inBatches(users, async (chunk) => {
    await db.user.createMany({
      skipDuplicates: true,
      data: chunk.map((n) => {
        const email = benchEmail(market, n);
        return {
          id: benchUserId(n),
          market,
          locale,
          emailHash: pii.hash(market, 'email', email),
          emailEnc: pii.encrypt(market, email),
          emailVerifiedAt: now,
          passwordHash,
        };
      }),
    });
    await db.profile.createMany({
      skipDuplicates: true,
      data: chunk.map((n) => ({ userId: benchUserId(n), displayName: `Bench ${n}` })),
    });
  });
  console.log(`${market}: ${plan.users} kullanıcı (${elapsed()})`);

  const corpus = await loadBenchCorpus(db, places, market);
  const generator = createGenerator(corpus, market, config.currency, {
    seed,
    now,
    days: 60,
    sellers: users.map(benchUserId),
  });
  const sellerOf: string[] = [];
  const prices: (bigint | null)[] = [];
  const titles: string[] = [];
  for (let from = 0; from < plan.listings; from += BATCH) {
    const rows: Prisma.ListingCreateManyInput[] = [];
    for (let n = from; n < Math.min(plan.listings, from + BATCH); n += 1) {
      const listing = generator.listing(n);
      sellerOf[n] = listing.sellerId;
      prices[n] = listing.priceMinor;
      titles[n] = listing.title;
      rows.push({
        ...listing,
        originalLocale: listing.originalLocale as Prisma.ListingCreateManyInput['originalLocale'],
        attributes: listing.attributes as Prisma.InputJsonObject,
        delivery: listing.delivery as Prisma.ListingCreateManyInput['delivery'] & string[],
        status: 'ACTIVE',
        expiresAt: new Date(now.getTime() + 30 * 86_400_000),
      });
    }
    await db.listing.createMany({ skipDuplicates: true, data: rows });
  }
  console.log(`${market}: ${plan.listings} ilan (${elapsed()})`);

  const random = seededRandom(seed + 1);
  for (let from = 0; from < plan.loadUsers; from += 200) {
    const conversations: Relations['conversations'] = [];
    const messages: Relations['messages'] = [];
    const notifications = [];
    const favorites = [];
    const orders = [];
    for (let buyer = from; buyer < Math.min(plan.loadUsers, from + 200); buyer += 1) {
      const related = relationsFor(plan, (n) => sellerOf[n]!, buyer, now, random);
      conversations.push(...related.conversations);
      messages.push(...related.messages);
      for (let k = 0; k < plan.notificationsPerUser; k += 1) {
        const conversation = related.conversations[k % related.conversations.length]!;
        notifications.push({
          id: benchId(ID_BASE.notification + buyer * plan.notificationsPerUser + k),
          userId: benchUserId(buyer),
          type: 'messageNew',
          data: {
            conversationId: encodeId(market, conversation.id),
            listingTitle: titles[Number.parseInt(conversation.listingId.slice(-12), 16)] ?? '',
            from: 'Bench',
          },
          inApp: true,
          readAt: k < plan.notificationsPerUser / 2 ? now : null,
          createdAt: new Date(now.getTime() - k * 3_600_000),
        });
      }
      for (let k = 0; k < plan.favoritesPerUser; k += 1) {
        const listing = (buyer * 7919 + k * 104_729) % plan.listings;
        favorites.push({
          id: benchId(ID_BASE.favorite + buyer * plan.favoritesPerUser + k),
          userId: benchUserId(buyer),
          listingId: benchId(listing),
          priceAtSave: prices[listing] ?? null,
        });
      }
      for (let k = 0; k < plan.ordersPerUser; k += 1) {
        const conversation = related.conversations[k % related.conversations.length]!;
        const listing = Number.parseInt(conversation.listingId.slice(-12), 16);
        const item = prices[listing] ?? 10_000n;
        const commission = (item * 500n) / 10_000n;
        const at = new Date(now.getTime() - (k + 1) * 86_400_000);
        orders.push({
          id: benchId(ID_BASE.order + buyer * plan.ordersPerUser + k),
          listingId: conversation.listingId,
          listingTitle: titles[listing] ?? '',
          sellerId: conversation.sellerId,
          buyerId: conversation.buyerId,
          status: 'COMPLETED' as const,
          fulfillment: 'PICKUP' as const,
          currency: config.currency,
          itemMinor: item,
          buyerTotalMinor: item,
          sellerCommissionMinor: commission,
          sellerNetMinor: item - commission,
          paymentDeadline: at,
          paidAt: at,
          deliveredAt: at,
          completedAt: at,
          createdAt: at,
        });
      }
    }
    await inBatches(conversations, (chunk) =>
      db.conversation.createMany({
        skipDuplicates: true,
        data: chunk.map((c) => ({
          ...c,
          buyerMarket: market,
          lastKind: 'TEXT' as const,
          lastSide: 'SELLER' as const,
          createdAt: c.lastMessageAt,
        })),
      }),
    );
    await inBatches(messages, (chunk) =>
      db.message.createMany({ skipDuplicates: true, data: chunk }),
    );
    await inBatches(notifications, (chunk) =>
      db.notification.createMany({ skipDuplicates: true, data: chunk }),
    );
    await inBatches(favorites, (chunk) =>
      db.favorite.createMany({ skipDuplicates: true, data: chunk }),
    );
    await inBatches(orders, (chunk) => db.order.createMany({ skipDuplicates: true, data: chunk }));
  }
  console.log(`${market}: ${plan.loadUsers} yük kullanıcısının ilişkileri (${elapsed()})`);
  await db.$executeRawUnsafe('ANALYZE');
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const env = parseEnv({ ...process.env, JOBS_WORKER_ENABLED: 'false' });
  const market = (args.market ?? 'TR').toUpperCase() as Market;
  const url = market === 'BG' ? env.DATABASE_URL_BG : env.DATABASE_URL_TR;
  console.log(`Hedef veritabanı: ${assertBenchDatabase(url)}`);
  const password = process.env.BENCH_PASSWORD ?? 'bench-load-password';
  const plan: SeedPlan = {
    ...DEFAULT_PLAN,
    ...(args.users && { users: Number(args.users) }),
    ...(args['load-users'] && { loadUsers: Number(args['load-users']) }),
    ...(args.listings && { listings: Number(args.listings) }),
  };
  const app = await NestFactory.createApplicationContext(LoadSeedModule.forRoot(env), {
    logger: ['error', 'warn'],
  });
  try {
    // Tek parola karması tüm kullanıcılara: girişte gerçek argon2 doğrulaması yine çalışır.
    const passwordHash = await app.get(PasswordService).hash(password);
    await seedMarket(
      app.get(DatabaseRouter).db(market),
      app.get(PlacesService),
      app.get(PiiCrypto),
      passwordHash,
      market,
      plan,
      Number(args.seed ?? 42),
    );
  } finally {
    await app.close();
  }
}

if (process.argv[1]?.endsWith('load-seed.js')) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
/* v8 ignore stop */
