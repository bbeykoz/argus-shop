import { randomUUID } from 'node:crypto';
import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import { RedisService } from '../infra/redis.service.js';
import { ImageEmbedder } from './image-embedder.js';
import { PhotoUnreadable, unpackVector } from './photo-vector.js';

/** Aramanın açık kaldığı süre; her sayfa açılışında yeniden başlar. */
const TTL_SECONDS = 60 * 60;

const keyOf = (market: Market, id: string) => `photo-search:${market}:${id}`;
const unavailable = () =>
  new AppException('listing.errors.photoSearchUnavailable', HttpStatus.SERVICE_UNAVAILABLE);

/**
 * Fotoğrafla arama (rakip 3c, ADR-0124). Fotoğraf saklanmaz: yalnızca 384 baytlık görsel özeti
 * bir saat durur ve arama ona rastgele bir kimlikle ulaşır. Özetten fotoğraf geri üretilemez.
 */
@Injectable()
export class PhotoSearchService {
  private readonly logger = new Logger(PhotoSearchService.name);

  constructor(
    private readonly embedder: ImageEmbedder,
    private readonly redis: RedisService,
  ) {}

  async create(market: Market, image: Uint8Array): Promise<{ readonly id: string }> {
    if (!getMarketConfig(market).listing.photoSearch.enabled) throw unavailable();
    let vector: Uint8Array;
    try {
      vector = await this.embedder.embed(image);
    } catch (error) {
      if (error instanceof PhotoUnreadable) {
        throw new AppException(
          'listing.errors.photoSearchUnreadable',
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }
      this.logger.warn(`Fotoğrafla arama yapılamadı: ${String(error)}`);
      throw unavailable();
    }
    const id = randomUUID();
    try {
      const client = await this.redis.ready();
      const value = Buffer.from(vector).toString('base64');
      await client.set(keyOf(market, id), value, 'EX', TTL_SECONDS);
    } catch {
      throw unavailable();
    }
    return { id };
  }

  /** Aramanın görsel özeti; süresi dolduysa 410. */
  async vector(market: Market, id: string): Promise<number[]> {
    let value: string | null;
    try {
      value = await (await this.redis.ready()).getex(keyOf(market, id), 'EX', TTL_SECONDS);
    } catch {
      throw unavailable();
    }
    const vector = value ? unpackVector(Buffer.from(value, 'base64')) : null;
    if (!vector) throw new AppException('listing.errors.photoSearchExpired', HttpStatus.GONE);
    return vector;
  }
}
