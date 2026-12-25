import { randomUUID } from 'node:crypto';
import { withoutStoreOnly } from '@argus/config';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { Locale } from '@argus/types';
import type { AuthUser } from '../auth/auth.types.js';
import { CatalogService, type CategoryNode } from '../catalog/catalog.service.js';
import { AppException } from '../common/app.exception.js';
import { ENV, type Env } from '../config/env.js';
import { RedisService } from '../infra/redis.service.js';
import { StorageService } from '../storage/storage.service.js';
import { ImageSuggester } from './image-suggester.js';

/** Öneri fotoğrafı küçük tutulur: uygulama uzun kenarı 1024 px'e indirir. */
export const SUGGESTION_MAX_BYTES = 1024 * 1024;
export const SUGGESTION_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const SUGGESTION_LIMIT = 3;
const URL_TTL_SECONDS = 300;
const DAY_SECONDS = 24 * 60 * 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Kullanıcıya özel yükleme öneki; dosya öneriden sonra silinir. */
export const suggestionPrefix = (auth: Pick<AuthUser, 'market' | 'userId'>) =>
  `uploads/suggestions/${auth.market.toLowerCase()}/${auth.userId}/`;

export interface SuggestedCategory {
  readonly id: string;
  readonly name: string;
  /** Üst kategorilerin adları (kökten). */
  readonly parents: readonly string[];
  readonly listingType: string;
}

interface Leaf {
  readonly node: CategoryNode;
  readonly parents: readonly string[];
}

/**
 * Fotoğraftan ilan önerisi (ADR-0070). Fotoğraf imzalı adresle özel depoya yüklenir, öneri
 * istenince sağlayıcıya verilir ve her durumda silinir. Kullanıcı başına günlük sınır var
 * (sağlayıcı ücretli olacak). Önerilen kategorilerden yalnızca markette görünen yapraklar
 * döner.
 */
@Injectable()
export class ListingSuggestionsService {
  private readonly logger = new Logger(ListingSuggestionsService.name);

  constructor(
    private readonly suggester: ImageSuggester,
    private readonly storage: StorageService,
    private readonly catalog: CatalogService,
    private readonly redis: RedisService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async createUpload(auth: AuthUser, contentType: string, size: number) {
    assertFile(contentType, size);
    return this.storage.createUpload(`${suggestionPrefix(auth)}${randomUUID()}`, contentType, size);
  }

  async suggest(auth: AuthUser, locale: Locale, key: string) {
    const prefix = suggestionPrefix(auth);
    if (!key.startsWith(prefix) || !UUID.test(key.slice(prefix.length))) throw missing();
    try {
      const object = await this.storage.head(key);
      if (!object) throw missing();
      assertFile(object.contentType, object.size);
      await this.countAttempt(auth);
      const result = await this.suggester.suggest(
        auth.market,
        locale,
        {
          contentType: object.contentType,
          size: object.size,
          read: () => this.storage.get(key, SUGGESTION_MAX_BYTES),
          url: () => this.storage.createDownload(key, URL_TTL_SECONDS),
        },
        SUGGESTION_LIMIT,
      );
      // Fotoğraftan ilan bireysel satıcının yoludur: yalnızca mağaza kategorileri önerilmez.
      const tree = withoutStoreOnly(await this.catalog.tree(auth.market, locale));
      const leaves = leafIndex(tree);
      const categories: SuggestedCategory[] = [];
      for (const id of new Set(result.categoryIds)) {
        const leaf = leaves.get(id);
        if (!leaf) continue;
        categories.push({
          id,
          name: leaf.node.name,
          parents: leaf.parents,
          listingType: leaf.node.listingType,
        });
        if (categories.length === SUGGESTION_LIMIT) break;
      }
      const title = result.title?.trim().slice(0, 100) || null;
      return { categories, title };
    } finally {
      await this.storage.delete(key).catch((error: unknown) => {
        this.logger.warn({ err: error, key }, 'Öneri fotoğrafı silinemedi');
      });
    }
  }

  /** Günlük sınır (sağlayıcı sorgularının kötüye kullanımına karşı). */
  private async countAttempt(auth: AuthUser): Promise<void> {
    let attempts: number;
    try {
      const client = await this.redis.ready();
      const key = `suggest:${auth.market}:${auth.userId}`;
      attempts = await client.incr(key);
      if (attempts === 1) await client.expire(key, DAY_SECONDS);
    } catch {
      throw new AppException('common.errors.unavailable', HttpStatus.SERVICE_UNAVAILABLE);
    }
    if (attempts > this.env.LISTING_SUGGESTIONS_PER_DAY) {
      throw new AppException('listing.errors.suggestionLimit', HttpStatus.TOO_MANY_REQUESTS);
    }
  }
}

function missing() {
  return new AppException('listing.errors.photoMissing', HttpStatus.UNPROCESSABLE_ENTITY);
}

function assertFile(contentType: string, size: number) {
  if (!(SUGGESTION_CONTENT_TYPES as readonly string[]).includes(contentType)) {
    throw new AppException('listing.errors.photoTypeInvalid', HttpStatus.BAD_REQUEST, {
      fields: [{ field: 'contentType', code: 'invalid_value' }],
    });
  }
  if (size <= 0 || size > SUGGESTION_MAX_BYTES) {
    throw new AppException('listing.errors.photoTooLarge', HttpStatus.BAD_REQUEST, {
      values: { max: 1 },
      fields: [{ field: 'size', code: 'too_big' }],
    });
  }
}

/** Ağaçtaki yapraklar, kimliğe göre. */
function leafIndex(tree: readonly CategoryNode[]): Map<string, Leaf> {
  const leaves = new Map<string, Leaf>();
  const walk = (nodes: readonly CategoryNode[], parents: readonly string[]) => {
    for (const node of nodes) {
      if (node.children.length === 0) leaves.set(node.id, { node, parents });
      else walk(node.children, [...parents, node.name]);
    }
  };
  walk(tree, []);
  return leaves;
}
