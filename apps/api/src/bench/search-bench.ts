import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { type DynamicModule, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { CatalogModule } from '../catalog/catalog.module.js';
import { parseArgs } from '../cli.js';
import { ConfigModule } from '../config/config.module.js';
import { parseEnv, type Env } from '../config/env.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { InfraModule } from '../infra/infra.module.js';
import { PlacesModule } from '../places/places.module.js';
import { PlacesService } from '../places/places.service.js';
import { SearchIndexService, type BulkOperation } from '../search/search-index.service.js';
import { SearchModule } from '../search/search.module.js';
import { SearchService } from '../search/search.service.js';
import { loadBenchCorpus } from './bench-corpus.js';
import { createGenerator } from './bench-generator.js';
import {
  summarize,
  TR_BENCH_QUERIES,
  type BenchQuery,
  type LatencySummary,
} from './bench-queries.js';

/** Kabul ölçütü (FAZLAR.md Faz 3): süzgeçli aramada p95 < 300 ms. */
export const P95_TARGET_MS = 300;

/** Ölçüm yalnızca bu önekli dizinlerde çalışır: canlı dizine dokunmaz (Faz 3 kararı). */
export const BENCH_PREFIX = 'argus-bench';

export interface QueryResult {
  readonly name: string;
  readonly latency: LatencySummary;
  readonly total: number;
}

/** Sonuç tablosu (Markdown): ILERLEME ve ADR'ye aynen konur. */
export function resultTable(results: readonly QueryResult[], overall: LatencySummary): string {
  const ms = (value: number) => value.toFixed(1);
  const rows = results.map(
    (r) =>
      `| ${r.name} | ${r.total} | ${ms(r.latency.p50)} | ${ms(r.latency.p95)} | ${ms(r.latency.p99)} |`,
  );
  return [
    '| Sorgu | Sonuç | p50 (ms) | p95 (ms) | p99 (ms) |',
    '| --- | ---: | ---: | ---: | ---: |',
    ...rows,
    `| **Tümü** | | **${ms(overall.p50)}** | **${ms(overall.p95)}** | **${ms(overall.p99)}** |`,
  ].join('\n');
}

/* v8 ignore start -- süreç girişi: ölçüm yığına karşı elle çalıştırılır (ADR-0023). */
@Module({})
class BenchModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: BenchModule,
      imports: [ConfigModule.forRoot(env), InfraModule, CatalogModule, PlacesModule, SearchModule],
    };
  }
}

async function load(
  index: SearchIndexService,
  databases: DatabaseRouter,
  places: PlacesService,
  market: Market,
  count: number,
  batch: number,
  seed: number,
): Promise<void> {
  const corpus = await loadBenchCorpus(databases.db(market), places, market);
  const generator = createGenerator(corpus, market, getMarketConfig(market).currency, {
    seed,
    now: new Date(),
    days: 90,
  });
  const target = await index.createIndex(market);
  await index.client.indices.putSettings({
    index: target,
    settings: { index: { refresh_interval: '-1' } },
  });
  const started = Date.now();
  const inFlight = new Set<Promise<void>>();
  for (let from = 0; from < count; from += batch) {
    const operations: BulkOperation[] = [];
    for (let n = from; n < Math.min(count, from + batch); n += 1) {
      operations.push({ action: 'index', document: generator.next(n), version: 1n });
    }
    const write = index.bulk(target, operations).then(({ failed }) => {
      if (failed.size > 0)
        throw new Error(`${failed.size} belge yazılamadı: ${[...failed.values()][0]}`);
    });
    const tracked = write.finally(() => inFlight.delete(tracked));
    inFlight.add(tracked);
    if (inFlight.size >= 3) await Promise.race(inFlight);
    if ((from + batch) % 100_000 === 0) {
      console.log(`  ${from + batch} belge (${((Date.now() - started) / 1000).toFixed(0)} sn)`);
    }
  }
  await Promise.all(inFlight);
  await index.client.indices.putSettings({
    index: target,
    settings: { index: { refresh_interval: '1s' } },
  });
  await index.client.indices.refresh({ index: target });
  await index.swapAlias(market, target);
  console.log(`Yükleme bitti: ${count} belge, ${((Date.now() - started) / 1000).toFixed(0)} sn`);
}

async function measure(
  search: SearchService,
  market: Market,
  queries: readonly BenchQuery[],
  runs: number,
  concurrency: number,
): Promise<{ results: QueryResult[]; overall: LatencySummary }> {
  const locale = getMarketConfig(market).defaultLocale;
  const totals = new Map<string, number>();
  // Isınma: önbellekler (katalog, adres, ES sorgu önbelleği dışı yollar) dolsun.
  for (const query of queries) {
    for (let i = 0; i < 5; i += 1) {
      const result = await search.search(market, locale, query.params);
      totals.set(query.name, result.total.value);
    }
  }
  const samples = new Map<string, number[]>(queries.map((q) => [q.name, []]));
  const jobs = queries.flatMap((query) => Array.from({ length: runs }, () => query));
  // Karışık sıra: aynı sorgu art arda gelip ES istek önbelleğinden dönmesin.
  for (let i = jobs.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [jobs[i], jobs[j]] = [jobs[j]!, jobs[i]!];
  }
  let next = 0;
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (next < jobs.length) {
        const query = jobs[next++]!;
        const start = performance.now();
        await search.search(market, locale, query.params);
        samples.get(query.name)!.push(performance.now() - start);
      }
    }),
  );
  const results = queries.map((query) => ({
    name: query.name,
    latency: summarize(samples.get(query.name)!),
    total: totals.get(query.name) ?? 0,
  }));
  return { results, overall: summarize([...samples.values()].flat()) };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const market: Market = 'TR';
  const count = Number(args.count ?? 1_000_000);
  const env = parseEnv({ ...process.env, JOBS_WORKER_ENABLED: 'false' });
  if (!env.SEARCH_INDEX_PREFIX.startsWith(BENCH_PREFIX)) {
    throw new Error(`SEARCH_INDEX_PREFIX "${BENCH_PREFIX}" ile başlamalı (canlı dizin korunur).`);
  }
  const app = await NestFactory.createApplicationContext(BenchModule.forRoot(env), {
    logger: ['error', 'warn'],
  });
  try {
    const index = app.get(SearchIndexService);
    if (args['skip-load'] === undefined) {
      console.log(`Yükleniyor: ${count} sentetik ilan → ${index.alias(market)}`);
      await load(
        index,
        app.get(DatabaseRouter),
        app.get(PlacesService),
        market,
        count,
        Number(args.batch ?? 5000),
        Number(args.seed ?? 42),
      );
    }
    const stats = await index.client.indices.stats({
      index: index.alias(market),
      metric: ['docs', 'store'],
    });
    const docs = stats._all.primaries?.docs?.count ?? 0;
    const bytes = stats._all.primaries?.store?.size_in_bytes ?? 0;
    console.log(`Dizin: ${docs} belge, ${(bytes / 1024 ** 3).toFixed(2)} GiB`);
    const runs = Number(args.runs ?? 200);
    const concurrency = Number(args.concurrency ?? 4);
    const { results, overall } = await measure(
      app.get(SearchService),
      market,
      TR_BENCH_QUERIES,
      runs,
      concurrency,
    );
    console.log(`\n${runs} tekrar/sorgu, ${concurrency} eş zamanlı istek\n`);
    console.log(resultTable(results, overall));
    const failing = results.filter((r) => r.latency.p95 >= P95_TARGET_MS);
    if (failing.length > 0 || overall.p95 >= P95_TARGET_MS) {
      console.error(
        `\nHedef aşıldı (p95 < ${P95_TARGET_MS} ms): ${failing.map((r) => r.name).join(', ')}`,
      );
      process.exitCode = 1;
    }
    if (args.drop !== undefined) {
      const state = await index.state(market);
      if (state.index) await index.dropIndex(state.index);
      console.log('Ölçüm dizini silindi.');
    }
  } finally {
    await app.close();
  }
}

if (process.argv[1]?.endsWith('search-bench.js')) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
/* v8 ignore stop */
