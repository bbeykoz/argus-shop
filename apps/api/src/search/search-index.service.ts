import { Client, errors, type estypes } from '@elastic/elasticsearch';
import type { Market } from '@argus/types';
import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import type { ListingDocument } from './search-document.js';
import {
  aliasName,
  INDEX_MAPPING_VERSION,
  INDEX_MAPPINGS,
  indexSettings,
  versionedName,
} from './search-index.js';

/** Toplu yazma işlemi: belge yaz veya sil. Sürüm outbox sıra numarasıdır (ADR-0019). */
export type BulkOperation =
  | { readonly action: 'index'; readonly document: ListingDocument; readonly version: bigint }
  | { readonly action: 'delete'; readonly id: string; readonly version: bigint };

export interface BulkResult {
  /** Yazılamayan belgeler: kimlik → hata nedeni (sürüm çakışması ve olmayan belge hariç). */
  readonly failed: ReadonlyMap<string, string>;
}

export interface IndexState {
  /** Takma adın gösterdiği asıl dizin; yoksa null. */
  readonly index: string | null;
  readonly mappingVersion: number | null;
}

/**
 * Elasticsearch işlemleri: dizin kurma, takma ad taşıma, toplu yazma. Yazmalar
 * `external_gte` sürümüyle yapılır: aynı ilanın eski bir değişikliği yenisinin üstüne yazılamaz,
 * aynı değişikliğin tekrarı zararsızdır.
 */
@Injectable()
export class SearchIndexService implements OnModuleDestroy {
  readonly client: Client;
  private readonly prefix: string;
  private readonly replicas: number;

  constructor(@Inject(ENV) env: Env) {
    this.client = new Client({
      node: env.ELASTICSEARCH_URL,
      ...(env.ELASTICSEARCH_API_KEY ? { auth: { apiKey: env.ELASTICSEARCH_API_KEY } } : {}),
      requestTimeout: 30_000,
      maxRetries: 2,
    });
    this.prefix = env.SEARCH_INDEX_PREFIX;
    this.replicas = env.SEARCH_INDEX_REPLICAS;
  }

  alias(market: Market): string {
    return aliasName(this.prefix, market);
  }

  async state(market: Market): Promise<IndexState> {
    const alias = this.alias(market);
    try {
      const response = await this.client.indices.getAlias({ name: alias });
      const index = Object.keys(response)[0] ?? null;
      if (!index) return { index: null, mappingVersion: null };
      const mapping = await this.client.indices.getMapping({ index });
      const meta = mapping[index]?.mappings._meta as { mappingVersion?: number } | undefined;
      return { index, mappingVersion: meta?.mappingVersion ?? null };
    } catch (error) {
      if (error instanceof errors.ResponseError && error.statusCode === 404) {
        return { index: null, mappingVersion: null };
      }
      throw error;
    }
  }

  /** Takma ad yoksa veya eşleme sürümü eskiyse yeniden dizinleme gerekir. */
  needsRebuild(state: IndexState): boolean {
    return state.index === null || (state.mappingVersion ?? 0) < INDEX_MAPPING_VERSION;
  }

  /** Yeni, boş asıl dizin (takma adsız). */
  async createIndex(market: Market, now = new Date()): Promise<string> {
    const index = versionedName(this.prefix, market, now);
    await this.client.indices.create({
      index,
      settings: { index: indexSettings({ replicas: this.replicas, synonyms: true }) },
      mappings: INDEX_MAPPINGS,
    });
    return index;
  }

  /**
   * Takma adı tek işlemde yeni dizine taşır, sonra eski asıl dizinleri siler. Okuyan ve yazan
   * istekler arada boş dizin görmez: son yazılan ilanlar da takma ad taşınmadan aranabilir olur.
   */
  async swapAlias(market: Market, index: string): Promise<void> {
    const alias = this.alias(market);
    const current = await this.state(market);
    await this.client.indices.refresh({ index });
    await this.client.indices.updateAliases({
      actions: [
        ...(current.index ? [{ remove: { index: current.index, alias } }] : []),
        { add: { index, alias, is_write_index: true } },
      ],
    });
    const all = await this.client.indices.get({ index: `${alias}-*`, expand_wildcards: 'open' });
    const stale = Object.keys(all).filter((name) => name !== index);
    if (stale.length > 0) await this.client.indices.delete({ index: stale });
  }

  /** Yeni kurulan dizini kapatır (yeniden dizinleme yarıda kalırsa). */
  async dropIndex(index: string): Promise<void> {
    await this.client.indices.delete({ index }, { ignore: [404] });
  }

  async bulk(
    target: string,
    operations: readonly BulkOperation[],
    options: { readonly refresh?: boolean } = {},
  ): Promise<BulkResult> {
    const failed = new Map<string, string>();
    if (operations.length === 0) return { failed };
    const body = operations.flatMap((op): (estypes.BulkOperationContainer | ListingDocument)[] =>
      op.action === 'index'
        ? [
            {
              index: {
                _index: target,
                _id: op.document.id,
                version: Number(op.version),
                version_type: 'external_gte' as const,
              },
            },
            op.document,
          ]
        : [
            {
              delete: {
                _index: target,
                _id: op.id,
                version: Number(op.version),
                version_type: 'external_gte' as const,
              },
            },
          ],
    );
    const response = await this.client.bulk({
      operations: body,
      ...(options.refresh ? { refresh: 'wait_for' as const } : {}),
    });
    if (!response.errors) return { failed };
    for (const item of response.items) {
      const result = item.index ?? item.delete;
      if (!result?.error) continue;
      // Daha yeni sürüm zaten yazılmış veya silinecek belge yok: hata değil.
      if (result.status === 409 || result.status === 404) continue;
      failed.set(result._id ?? '?', `${result.error.type}: ${result.error.reason ?? ''}`);
    }
    return { failed };
  }

  async refresh(market: Market): Promise<void> {
    await this.client.indices.refresh({ index: this.alias(market) });
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.close();
  }
}
