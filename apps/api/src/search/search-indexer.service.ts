import { MARKETS, type Market } from '@argus/types';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import { Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { RedisService } from '../infra/redis.service.js';
import { EmbeddingQueue } from '../photo-search/embedding.queue.js';
import { buildDocument, type DocumentSource } from './search-document.js';
import { SearchIndexService, type BulkOperation } from './search-index.service.js';
import { SearchSourceLoader } from './search-source.js';

/** Aynı kayıt bu kadar denemede yazılamazsa bırakılır (hata günlüğe yazılır). */
export const MAX_ATTEMPTS = 5;
const REINDEX_BATCH = 500;
const REINDEX_LOCK_TTL_SECONDS = 60 * 60;
const MAX_BACKOFF_MS = 30_000;
const PURGE_EVERY_MS = 10 * 60_000;

interface OutboxRow {
  readonly id: bigint;
  readonly kind: 'LISTING' | 'SELLER' | 'CATEGORY';
  readonly entityId: string;
  readonly attempts: number;
}

export interface SyncResult {
  /** Bu turda alınan outbox kaydı (sıfırsa iş yok). */
  readonly claimed: number;
  readonly indexed: number;
  readonly deleted: number;
  readonly failed: number;
}

/** Görsel özeti henüz hesaplanmamış vitrin fotoğrafları. */
const missingEmbeddings = (sources: Iterable<DocumentSource | null>) =>
  [...sources].flatMap((source) => {
    const cover = source?.photos.cover;
    return cover && cover.embedding === null ? [cover.id] : [];
  });

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Outbox'tan arama dizinine aktarım ve yeniden dizinleme (ADR-0019).
 *
 * Her tur bir işlemde `FOR UPDATE SKIP LOCKED` ile kayıt alır: birden çok süreç aynı kaydı
 * işlemez. Satıcı ve kategori kayıtları o anki yayındaki ilanlara açılır (yeni ilan kayıtları).
 * Elasticsearch erişilemezse işlem geri alınır, kayıtlar sonraki turda yeniden denenir.
 */
@Injectable()
export class SearchIndexer implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(SearchIndexer.name);
  private stopped = false;
  private readonly loops: Promise<void>[] = [];

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly databases: DatabaseRouter,
    private readonly index: SearchIndexService,
    private readonly loader: SearchSourceLoader,
    private readonly redis: RedisService,
    private readonly embeddings: EmbeddingQueue,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.env.JOBS_WORKER_ENABLED) return;
    for (const market of MARKETS) this.loops.push(this.run(market));
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    await Promise.allSettled(this.loops);
  }

  /** Market döngüsü: dizin yoksa önce kurulur; sonra outbox sürekli boşaltılır. */
  private async run(market: Market): Promise<void> {
    let backoff = this.env.SEARCH_SYNC_INTERVAL_MS;
    let lastPurge = 0;
    let ready = false;
    while (!this.stopped) {
      try {
        if (!ready) {
          ready = await this.prepare(market);
          if (!ready) {
            await sleep(MAX_BACKOFF_MS);
            continue;
          }
        }
        const result = await this.syncOnce(market);
        if (Date.now() - lastPurge > PURGE_EVERY_MS) {
          await this.purge(market);
          lastPurge = Date.now();
        }
        backoff = this.env.SEARCH_SYNC_INTERVAL_MS;
        if (result.claimed < this.env.SEARCH_SYNC_BATCH) await sleep(backoff);
      } catch (error) {
        this.logger.warn(`Arama senkronu (${market}) başarısız: ${(error as Error).message}`);
        backoff = Math.min(backoff * 2, MAX_BACKOFF_MS);
        await sleep(backoff);
      }
    }
  }

  /**
   * Takma ad yoksa dizin kurulur (beklenir). Eşleme sürümü eskiyse eski dizine yazmaya devam
   * edilir, yeni dizin arka planda kurulur. Başka süreç kuruyorsa `false`: sonra tekrar bakılır.
   */
  private async prepare(market: Market): Promise<boolean> {
    const state = await this.index.state(market);
    if (!this.index.needsRebuild(state)) return true;
    if (state.index === null) return (await this.reindex(market)) !== null;
    void this.reindex(market).catch((error: Error) =>
      this.logger.error(`Yeniden dizinleme (${market}) başarısız: ${error.message}`),
    );
    return true;
  }

  /** Bir tur: en fazla `SEARCH_SYNC_BATCH` kayıt. */
  async syncOnce(
    market: Market,
    options: { readonly refresh?: boolean } = {},
  ): Promise<SyncResult> {
    const db = this.databases.db(market);
    const alias = this.index.alias(market);
    let unseen: string[] = [];
    const result = await db.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<OutboxRow[]>`
          SELECT "id", "kind", "entityId", "attempts" FROM "SearchOutbox"
          WHERE "processedAt" IS NULL
          ORDER BY "id"
          LIMIT ${this.env.SEARCH_SYNC_BATCH}
          FOR UPDATE SKIP LOCKED`;
        if (rows.length === 0) return { claimed: 0, indexed: 0, deleted: 0, failed: 0 };

        // Satıcı ve kategori kayıtları yayındaki ilanlarına açılır. Aynı varlığın birçok kaydı
        // (ör. katalog tohumunun her seçenek çevirisi) bir kez açılır. İlanın bu kayıttan daha
        // yeni bir bekleyen kaydı varsa yeni kayıt eklenmez: o kayıt değişiklikten sonra işlenir ve
        // yeniden dizinleme işaretinin üstündedir. Daha eski bekleyen kayıt yetmez (işaretin altında
        // kalmış ya da başka bir süreçte yüklenmiş olabilir). Kalan pencere: birden çok süreçte,
        // daha yeni kaydın kategori işleminden önce kaydedilip yüklenmesi (ADR-0096).
        const newest = new Map<string, bigint>();
        for (const row of rows) {
          if (row.kind === 'LISTING') continue;
          const key = `${row.kind}:${row.entityId}`;
          if ((newest.get(key) ?? 0n) < row.id) newest.set(key, row.id);
        }
        const notPending = (after: bigint) => Prisma.sql`NOT EXISTS (
          SELECT 1 FROM "SearchOutbox" p
          WHERE p."kind" = 'LISTING' AND p."entityId" = l."id" AND p."processedAt" IS NULL
            AND p."id" > ${after})`;
        for (const [key, after] of newest) {
          const [kind, entityId] = key.split(':') as ['SELLER' | 'CATEGORY', string];
          if (kind === 'SELLER') {
            await tx.$executeRaw`
              INSERT INTO "SearchOutbox" ("kind", "entityId")
              SELECT 'LISTING', l."id" FROM "Listing" l
              WHERE l."sellerId" = ${entityId}::uuid AND l."status" = 'ACTIVE'
                AND ${notPending(after)}`;
          } else {
            await tx.$executeRaw`
              INSERT INTO "SearchOutbox" ("kind", "entityId")
              SELECT 'LISTING', l."id" FROM "Listing" l
              JOIN "Category" c ON c."id" = l."categoryId"
              WHERE l."status" = 'ACTIVE'
                AND c."path" LIKE (SELECT "path" FROM "Category" WHERE "id" = ${entityId}::uuid) || '%'
                AND ${notPending(after)}`;
          }
        }

        // Aynı ilanın birden çok kaydı: en yenisinin sürümüyle bir kez yazılır.
        const versions = new Map<string, bigint>();
        const rowsByListing = new Map<string, OutboxRow[]>();
        for (const row of rows) {
          if (row.kind !== 'LISTING') continue;
          if ((versions.get(row.entityId) ?? 0n) < row.id) versions.set(row.entityId, row.id);
          rowsByListing.set(row.entityId, [...(rowsByListing.get(row.entityId) ?? []), row]);
        }
        const sources = await this.loader.load(market, [...versions.keys()]);
        unseen = missingEmbeddings(sources.values());
        const operations: BulkOperation[] = [...versions].map(([id, version]) => {
          const source = sources.get(id);
          return source
            ? { action: 'index', document: buildDocument(source), version }
            : { action: 'delete', id, version };
        });
        const { failed } = await this.index.bulk(alias, operations, options);

        const done: bigint[] = [];
        const retry: bigint[] = [];
        for (const row of rows) {
          const error = row.kind === 'LISTING' ? failed.get(row.entityId) : undefined;
          if (!error) {
            done.push(row.id);
          } else if (row.attempts + 1 >= MAX_ATTEMPTS) {
            this.logger.error(`İlan ${row.entityId} dizine yazılamadı, bırakıldı: ${error}`);
            done.push(row.id);
          } else {
            retry.push(row.id);
          }
        }
        if (done.length > 0) {
          await tx.$executeRaw`
            UPDATE "SearchOutbox" SET "processedAt" = now() WHERE "id" = ANY(${done}::bigint[])`;
        }
        if (retry.length > 0) {
          await tx.$executeRaw`
            UPDATE "SearchOutbox" SET "attempts" = "attempts" + 1 WHERE "id" = ANY(${retry}::bigint[])`;
        }
        const deleted = operations.filter((op) => op.action === 'delete').length;
        return {
          claimed: rows.length,
          indexed: operations.length - deleted - failed.size,
          deleted,
          failed: failed.size,
        };
      },
      { timeout: 60_000 },
    );
    await this.embeddings.request(market, unseen);
    return result;
  }

  /** Outbox'ı boşalana kadar işler (testler ve komut satırı). */
  async drain(market: Market, options: { readonly refresh?: boolean } = {}): Promise<number> {
    let total = 0;
    for (;;) {
      const result = await this.syncOnce(market, options);
      total += result.claimed;
      if (result.claimed === 0) return total;
    }
  }

  /** Saklama süresi dolan işlenmiş kayıtlar silinir. */
  async purge(market: Market, now = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - this.env.SEARCH_OUTBOX_RETENTION_HOURS * 3_600_000);
    return this.databases.db(market).$executeRaw`
      DELETE FROM "SearchOutbox" WHERE "processedAt" IS NOT NULL AND "processedAt" < ${cutoff}`;
  }

  /**
   * Yeni dizin kurar, yayındaki bütün ilanları yazar, takma adı taşır. Bu sırada gelen
   * değişiklikler eski dizine yazılmaya devam eder; taşımadan sonra başlangıç işaretinden
   * yeni ilan kayıtları yeniden oynatılır (yeni dizin de güncel olur). Başka süreç
   * dizinliyorsa `null` döner. Dönen değer yazılan belge sayısıdır.
   */
  async reindex(market: Market): Promise<number | null> {
    const lockKey = `search:reindex:${market}`;
    const redis = await this.redis.ready();
    const locked = await redis.set(
      lockKey,
      String(process.pid),
      'EX',
      REINDEX_LOCK_TTL_SECONDS,
      'NX',
    );
    if (locked !== 'OK') return null;
    const db = this.databases.db(market);
    let target: string | undefined;
    try {
      const [row] = await db.$queryRaw<{ mark: bigint }[]>`
        SELECT COALESCE(MAX("id"), 0)::bigint AS "mark" FROM "SearchOutbox"`;
      const mark = row?.mark ?? 0n;
      target = await this.index.createIndex(market);
      let written = 0;
      let cursor: string | undefined;
      for (;;) {
        const rows = await db.listing.findMany({
          where: { status: 'ACTIVE', ...(cursor ? { id: { gt: cursor } } : {}) },
          select: { id: true },
          orderBy: { id: 'asc' },
          take: REINDEX_BATCH,
        });
        if (rows.length === 0) break;
        cursor = rows.at(-1)!.id;
        const sources = await this.loader.load(
          market,
          rows.map((r) => r.id),
        );
        const operations: BulkOperation[] = [];
        for (const source of sources.values()) {
          if (source)
            operations.push({ action: 'index', document: buildDocument(source), version: mark });
        }
        const { failed } = await this.index.bulk(target, operations);
        for (const [id, error] of failed) this.logger.error(`İlan ${id} dizinlenemedi: ${error}`);
        written += operations.length - failed.size;
        await this.embeddings.request(market, missingEmbeddings(sources.values()));
      }
      await this.index.swapAlias(market, target);
      target = undefined;
      // Kurulum sırasında işlenen değişiklikler yeni dizine de yazılsın.
      await db.$executeRaw`
        UPDATE "SearchOutbox" SET "processedAt" = NULL, "attempts" = 0
        WHERE "id" > ${mark} AND "kind" = 'LISTING' AND "processedAt" IS NOT NULL`;
      this.logger.log(`Arama dizini (${market}) yeniden kuruldu: ${written} ilan.`);
      return written;
    } finally {
      if (target) await this.index.dropIndex(target).catch(() => undefined);
      await redis.del(lockKey).catch(() => undefined);
    }
  }
}
