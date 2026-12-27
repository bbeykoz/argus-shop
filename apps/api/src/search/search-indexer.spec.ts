import type { Market } from '@argus/types';
import type { DatabaseRouter } from '../infra/database-router.js';
import type { RedisService } from '../infra/redis.service.js';
import type { EmbeddingQueue } from '../photo-search/embedding.queue.js';
import { testEnv } from '../test-env.js';
import type { DocumentSource } from './search-document.js';
import type { BulkOperation, IndexState, SearchIndexService } from './search-index.service.js';
import { MAX_ATTEMPTS, SearchIndexer } from './search-indexer.service.js';
import type { SearchSourceLoader } from './search-source.js';

type Kind = 'LISTING' | 'SELLER' | 'CATEGORY';
const row = (id: number, kind: Kind, entityId: string, attempts = 0) => ({
  id: BigInt(id),
  kind,
  entityId,
  attempts,
});

const source = (id: string) =>
  ({
    listing: {
      id,
      title: id,
      description: '',
      originalLocale: 'tr',
      categoryId: 'c',
      attributes: {},
      priceMinor: null,
      currency: 'TRY',
      negotiable: false,
      swap: false,
      delivery: [],
      safePayment: false,
      placeId: null,
      neighborhood: null,
      sellerId: 's',
      publishedAt: null,
      updatedAt: new Date(0),
    },
    category: { path: ['c'], listingType: 'DIGITAL', names: [] },
    attributes: [],
    place: null,
    sellerBusiness: false,
    photos: { count: 0, coverKey: null },
  }) satisfies DocumentSource;

function setup(
  options: { batches?: ReturnType<typeof row>[][]; env?: Record<string, string> } = {},
) {
  const batches = [...(options.batches ?? [])];
  const executed: { sql: string; values: unknown[] }[] = [];
  const execute = vi.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
    executed.push({ sql: strings.join('?'), values });
    return 3;
  });
  const query = vi.fn(async (strings: TemplateStringsArray) =>
    strings.join('').includes('MAX("id")') ? [{ mark: 42n }] : (batches.shift() ?? []),
  );
  const tx = { $queryRaw: query, $executeRaw: execute };
  const pages: { id: string }[][] = [[{ id: 'a' }, { id: 'b' }], []];
  const db = {
    ...tx,
    $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    listing: { findMany: vi.fn(async () => pages.shift() ?? []) },
  };
  const bulkCalls: { target: string; operations: readonly BulkOperation[] }[] = [];
  const failed = new Map<string, string>();
  const index = {
    alias: (market: Market) => `argus-listings-${market.toLowerCase()}`,
    state: vi.fn(async (): Promise<IndexState> => ({
      index: 'argus-listings-tr-1',
      mappingVersion: 1,
    })),
    needsRebuild: vi.fn(() => false),
    createIndex: vi.fn(async () => 'argus-listings-tr-2'),
    swapAlias: vi.fn(async () => undefined),
    dropIndex: vi.fn(async () => undefined),
    bulk: vi.fn(async (target: string, operations: readonly BulkOperation[]) => {
      bulkCalls.push({ target, operations });
      return { failed };
    }),
  };
  const loader = {
    load: vi.fn(async (_m: Market, ids: readonly string[]) => {
      return new Map(ids.map((id) => [id, id.startsWith('gone') ? null : source(id)]));
    }),
  };
  const redisClient = {
    set: vi.fn(async () => 'OK' as string | null),
    del: vi.fn(async () => 1),
  };
  const embeddings = { request: vi.fn(async () => undefined) };
  const indexer = new SearchIndexer(
    testEnv(options.env),
    { db: () => db } as unknown as DatabaseRouter,
    index as unknown as SearchIndexService,
    loader as unknown as SearchSourceLoader,
    { ready: async () => redisClient } as unknown as RedisService,
    embeddings as unknown as EmbeddingQueue,
  );
  return { indexer, db, executed, bulkCalls, failed, index, loader, redisClient, embeddings };
}

describe('görsel özet', () => {
  const withCover = (id: string, embedding: Uint8Array | null): DocumentSource => ({
    ...source(id),
    photos: { count: 1, coverKey: 'k', cover: { id: `photo-${id}`, embedding } },
  });

  it('özeti olmayan vitrin fotoğrafı sıraya girer; hesaplanan ve okunamayan girmez', async () => {
    const { indexer, loader, embeddings } = setup({
      batches: [[row(1, 'LISTING', 'a'), row(2, 'LISTING', 'b'), row(3, 'LISTING', 'gone-c')]],
    });
    loader.load.mockResolvedValueOnce(
      new Map<string, DocumentSource | null>([
        ['a', withCover('a', null)],
        ['b', withCover('b', new Uint8Array(0))],
        ['gone-c', null],
      ]) as never,
    );
    await indexer.syncOnce('TR');
    expect(embeddings.request).toHaveBeenCalledWith('TR', ['photo-a']);
  });

  it('yeniden dizinleme eski ilanların fotoğraflarını sıraya alır', async () => {
    const { indexer, loader, embeddings } = setup();
    loader.load.mockResolvedValueOnce(
      new Map([
        ['a', withCover('a', null)],
        ['b', withCover('b', new Uint8Array(384))],
      ]) as never,
    );
    await indexer.reindex('TR');
    expect(embeddings.request).toHaveBeenCalledWith('TR', ['photo-a']);
  });
});

describe('outbox turu', () => {
  it('ilan başına en yeni sürümle bir kez yazar; satıcı ve kategoriyi ilanlara açar', async () => {
    const { indexer, executed, bulkCalls } = setup({
      batches: [
        [
          row(1, 'LISTING', 'a'),
          row(2, 'LISTING', 'gone-b'),
          row(3, 'LISTING', 'a'),
          row(4, 'SELLER', 's1'),
          row(5, 'CATEGORY', 'c1'),
        ],
      ],
    });
    const result = await indexer.syncOnce('TR');
    expect(result).toEqual({ claimed: 5, indexed: 1, deleted: 1, failed: 0 });
    expect(bulkCalls).toHaveLength(1);
    expect(bulkCalls[0]!.target).toBe('argus-listings-tr');
    expect(
      bulkCalls[0]!.operations.map((op) => [
        op.action,
        op.version,
        op.action === 'index' ? op.document.id : op.id,
      ]),
    ).toEqual([
      ['index', 3n, 'a'],
      ['delete', 2n, 'gone-b'],
    ]);
    const sql = executed.map((e) => e.sql);
    expect(sql.some((s) => s.includes('"sellerId" = ?::uuid'))).toBe(true);
    expect(sql.some((s) => s.includes('c."path" LIKE'))).toBe(true);
    const processed = executed.find((e) => e.sql.includes('"processedAt" = now()'))!;
    expect(processed.values[0]).toEqual([1n, 2n, 3n, 4n, 5n]);
  });

  it('yazılamayan ilan yeniden denenir; deneme sınırında bırakılır', async () => {
    const { indexer, executed, failed } = setup({
      batches: [[row(1, 'LISTING', 'a'), row(2, 'LISTING', 'b', MAX_ATTEMPTS - 1)]],
    });
    failed.set('a', 'mapper_parsing_exception: x');
    failed.set('b', 'mapper_parsing_exception: y');
    const result = await indexer.syncOnce('TR');
    expect(result).toMatchObject({ claimed: 2, indexed: 0, failed: 2 });
    expect(executed.find((e) => e.sql.includes('"processedAt" = now()'))!.values[0]).toEqual([2n]);
    expect(executed.find((e) => e.sql.includes('"attempts" + 1'))!.values[0]).toEqual([1n]);
  });

  it('boş outbox; boşalana kadar işleme; eski kayıtları silme', async () => {
    const { indexer, executed } = setup({
      batches: [[row(1, 'LISTING', 'a')], [row(2, 'LISTING', 'b')]],
    });
    expect(await indexer.drain('TR', { refresh: true })).toBe(2);
    expect(await indexer.syncOnce('TR')).toEqual({ claimed: 0, indexed: 0, deleted: 0, failed: 0 });
    const now = new Date('2026-12-08T12:00:00Z');
    expect(await indexer.purge('TR', now)).toBe(3);
    expect(executed.at(-1)!.values[0]).toEqual(new Date('2026-12-07T12:00:00Z'));
  });
});

describe('yeniden dizinleme', () => {
  it('yeni dizine yazar, takma adı taşır, sonradan gelen değişiklikleri yeniden oynatır', async () => {
    const { indexer, index, bulkCalls, executed, redisClient } = setup();
    expect(await indexer.reindex('TR')).toBe(2);
    expect(bulkCalls[0]).toMatchObject({ target: 'argus-listings-tr-2' });
    expect(bulkCalls[0]!.operations.every((op) => op.version === 42n)).toBe(true);
    expect(index.swapAlias).toHaveBeenCalledWith('TR', 'argus-listings-tr-2');
    const replay = executed.find((e) => e.sql.includes('"processedAt" = NULL'))!;
    expect(replay.values).toEqual([42n]);
    expect(index.dropIndex).not.toHaveBeenCalled();
    expect(redisClient.del).toHaveBeenCalledWith('search:reindex:TR');
  });

  it('başka süreç kuruyorsa null; hata olursa yarım dizin silinir', async () => {
    const busy = setup();
    busy.redisClient.set.mockResolvedValueOnce(null);
    expect(await busy.indexer.reindex('TR')).toBeNull();
    expect(busy.index.createIndex).not.toHaveBeenCalled();

    const broken = setup();
    broken.index.swapAlias.mockRejectedValueOnce(new Error('es down'));
    await expect(broken.indexer.reindex('TR')).rejects.toThrow('es down');
    expect(broken.index.dropIndex).toHaveBeenCalledWith('argus-listings-tr-2');
    expect(broken.redisClient.del).toHaveBeenCalled();
  });

  it('yazılamayan belgeler sayılmaz', async () => {
    const { indexer, failed } = setup();
    failed.set('a', 'x');
    expect(await indexer.reindex('TR')).toBe(1);
  });
});

describe('işçi döngüsü', () => {
  const env = { JOBS_WORKER_ENABLED: 'true', SEARCH_SYNC_INTERVAL_MS: '100' };

  it('kapalıysa başlamaz', async () => {
    const { indexer, index } = setup();
    indexer.onApplicationBootstrap();
    await indexer.onModuleDestroy();
    expect(index.state).not.toHaveBeenCalled();
  });

  it('dizin yoksa önce kurar, sonra outbox işler; hata olursa bekleyip yeniden dener', async () => {
    const { indexer, index } = setup({ env });
    index.state.mockResolvedValue({ index: null, mappingVersion: null });
    index.needsRebuild.mockReturnValue(true);
    const reindex = vi.spyOn(indexer, 'reindex').mockResolvedValue(0);
    const sync = vi
      .spyOn(indexer, 'syncOnce')
      .mockRejectedValueOnce(new Error('es down'))
      .mockResolvedValue({ claimed: 0, indexed: 0, deleted: 0, failed: 0 });
    vi.spyOn(indexer, 'purge').mockResolvedValue(0);
    indexer.onApplicationBootstrap();
    await vi.waitFor(() => expect(sync.mock.calls.length).toBeGreaterThanOrEqual(4), {
      timeout: 3000,
    });
    await indexer.onModuleDestroy();
    expect(reindex).toHaveBeenCalledWith('TR');
    expect(reindex).toHaveBeenCalledWith('BG');
  });

  it('eski eşleme: eski dizine yazmaya devam eder, yeni dizin arka planda kurulur', async () => {
    const { indexer, index } = setup({ env });
    index.needsRebuild.mockReturnValue(true);
    const reindex = vi.spyOn(indexer, 'reindex').mockRejectedValue(new Error('disk full'));
    const sync = vi
      .spyOn(indexer, 'syncOnce')
      .mockResolvedValue({ claimed: 0, indexed: 0, deleted: 0, failed: 0 });
    vi.spyOn(indexer, 'purge').mockResolvedValue(0);
    indexer.onApplicationBootstrap();
    await vi.waitFor(() => expect(sync).toHaveBeenCalled(), { timeout: 3000 });
    await indexer.onModuleDestroy();
    expect(reindex).toHaveBeenCalled();
  });

  it('başka süreç dizini kuruyorsa bekler', async () => {
    const { indexer, index } = setup({ env });
    index.state.mockResolvedValue({ index: null, mappingVersion: null });
    index.needsRebuild.mockReturnValue(true);
    const reindex = vi.spyOn(indexer, 'reindex').mockResolvedValue(null);
    const sync = vi.spyOn(indexer, 'syncOnce');
    indexer.onApplicationBootstrap();
    await vi.waitFor(() => expect(reindex).toHaveBeenCalledTimes(2));
    const stopping = indexer.onModuleDestroy();
    expect(sync).not.toHaveBeenCalled();
    void stopping;
  });
});
