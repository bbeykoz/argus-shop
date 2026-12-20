import { Injectable } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { collectDefaultMetrics, Gauge, Histogram, Registry } from 'prom-client';
import { RedisService } from '../infra/redis.service.js';

/** BullMQ'nun varsayılan anahtar öneki ve iş durumlarının anahtarları. */
const BULL_PREFIX = 'bull';
const QUEUE_STATES = [
  ['waiting', 'wait', 'list'],
  ['active', 'active', 'list'],
  ['delayed', 'delayed', 'zset'],
  ['prioritized', 'prioritized', 'zset'],
  ['failed', 'failed', 'zset'],
] as const;

/** Etiketin değeri: eşleşen yol şablonu (`/v1/listings/:id`); eşleşmeyen tek değer. */
export function routeLabel(req: Pick<Request, 'baseUrl'> & { route?: { path?: unknown } }): string {
  const path = req.route?.path;
  return typeof path === 'string' ? `${req.baseUrl ?? ''}${path}` : 'unmatched';
}

/** Kuyruk adları `bull:<ad>:meta` anahtarlarından. */
export function queueNames(keys: readonly string[]): string[] {
  const names = new Set<string>();
  for (const key of keys) {
    const match = /^bull:(.+):meta$/.exec(key);
    if (match?.[1]) names.add(match[1]);
  }
  return [...names].sort();
}

/**
 * Prometheus metrikleri (Faz 9g, ADR-0077): süreç (CPU, bellek, olay döngüsü gecikmesi), HTTP
 * istek süresi (yöntem, yol şablonu, durum sınıfı) ve kuyruklardaki iş sayıları. Etiketlerde
 * kullanıcıya ait değer (kimlik, IP, sorgu metni) yoktur.
 */
@Injectable()
export class MetricsService {
  readonly registry = new Registry();
  readonly httpDuration: Histogram<'method' | 'route' | 'status'>;

  constructor(private readonly redis: RedisService) {
    collectDefaultMetrics({ register: this.registry, prefix: 'argus_' });
    this.httpDuration = new Histogram({
      name: 'argus_http_request_duration_seconds',
      help: 'HTTP istek süresi (saniye)',
      labelNames: ['method', 'route', 'status'],
      buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
      registers: [this.registry],
    });
    const queues = this.queueCounts.bind(this);
    new Gauge({
      name: 'argus_queue_jobs',
      help: 'Kuyruktaki iş sayısı (durum başına)',
      labelNames: ['queue', 'state'],
      registers: [this.registry],
      async collect() {
        this.reset();
        for (const [queue, state, count] of await queues()) this.set({ queue, state }, count);
      },
    });
  }

  /** Express ara katmanı: yanıt bitince süreyi yazar (`/metrics` hariç). */
  readonly middleware = (req: Request, res: Response, next: NextFunction): void => {
    const end = this.httpDuration.startTimer();
    res.on('finish', () => {
      const route = routeLabel(req);
      if (route === '/metrics') return;
      end({ method: req.method, route, status: `${Math.floor(res.statusCode / 100)}xx` });
    });
    next();
  };

  /** Kuyruk başına durum sayıları; Redis erişilemezse boş (metrik isteği düşmez). */
  async queueCounts(): Promise<[string, string, number][]> {
    try {
      const client = await this.redis.ready();
      const keys: string[] = [];
      let cursor = '0';
      do {
        const [next, batch] = await client.scan(
          cursor,
          'MATCH',
          `${BULL_PREFIX}:*:meta`,
          'COUNT',
          200,
        );
        cursor = next;
        keys.push(...batch);
      } while (cursor !== '0');
      const result: [string, string, number][] = [];
      for (const queue of queueNames(keys)) {
        const pipeline = client.pipeline();
        for (const [, suffix, kind] of QUEUE_STATES) {
          const key = `${BULL_PREFIX}:${queue}:${suffix}`;
          if (kind === 'list') pipeline.llen(key);
          else pipeline.zcard(key);
        }
        const replies = (await pipeline.exec()) ?? [];
        QUEUE_STATES.forEach(([state], i) => {
          result.push([queue, state, Number(replies[i]?.[1] ?? 0)]);
        });
      }
      return result;
    } catch {
      return [];
    }
  }
}
