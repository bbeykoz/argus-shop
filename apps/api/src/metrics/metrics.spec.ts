import { Controller, Get } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { ENV } from '../config/env.js';
import { RedisService } from '../infra/redis.service.js';
import { MetricsController } from './metrics.controller.js';
import { MetricsService, queueNames, routeLabel } from './metrics.service.js';

@Controller('v1/things')
class ThingsController {
  @Get(':id')
  one() {
    return {};
  }
}

const TOKEN = 'm'.repeat(40);

/** Kuyruk anahtarları ve uzunlukları olan sahte Redis. */
function fakeRedis(fail = false) {
  const client = {
    scan: vi.fn(async (cursor: string) =>
      cursor === '0'
        ? ['7', ['bull:mail:meta', 'bull:mail:wait']]
        : ['0', ['bull:order-timers:meta']],
    ),
    pipeline: () => {
      const calls: string[] = [];
      const chain = {
        llen: (key: string) => (calls.push(key), chain),
        zcard: (key: string) => (calls.push(key), chain),
        exec: async () =>
          calls.map((key) => [null, key.endsWith(':wait') ? 3 : key.endsWith(':failed') ? 1 : 0]),
      };
      return chain;
    },
  };
  return {
    ready: vi.fn(async () => {
      if (fail) throw new Error('down');
      return client;
    }),
  } as unknown as RedisService;
}

async function boot(env: Record<string, unknown>, redis = fakeRedis()) {
  const moduleRef = await Test.createTestingModule({
    controllers: [MetricsController, ThingsController],
    providers: [
      MetricsService,
      { provide: RedisService, useValue: redis },
      { provide: ENV, useValue: env },
    ],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  app.use(app.get(MetricsService).middleware);
  await app.init();
  return app;
}

describe('metrikler', () => {
  it('yol şablonu ve kuyruk adları', () => {
    expect(routeLabel({ baseUrl: '', route: { path: '/v1/listings/:id' } })).toBe(
      '/v1/listings/:id',
    );
    expect(routeLabel({ baseUrl: '' })).toBe('unmatched');
    expect(queueNames(['bull:mail:meta', 'bull:mail:wait', 'bull:a:b:meta', 'x'])).toEqual([
      'a:b',
      'mail',
    ]);
  });

  it('anahtarla: HTTP süresi yol şablonuyla, kuyruk sayıları; anahtarsız 404', async () => {
    const app = await boot({ METRICS_TOKEN: TOKEN, NODE_ENV: 'production' });
    await request(app.getHttpServer()).get('/v1/things/tr_123').expect(200);
    await request(app.getHttpServer()).get('/nope').expect(404);
    await request(app.getHttpServer()).get('/metrics').expect(404);
    await request(app.getHttpServer())
      .get('/metrics')
      .set('Authorization', 'Bearer yanlis')
      .expect(404);
    const res = await request(app.getHttpServer())
      .get('/metrics')
      .set('Authorization', `Bearer ${TOKEN}`)
      .expect(200);
    expect(res.headers['content-type']).toContain('text/plain');
    expect(res.text).toContain(
      'argus_http_request_duration_seconds_count{method="GET",route="/v1/things/:id",status="2xx"} 1',
    );
    expect(res.text).toContain('route="unmatched",status="4xx"');
    expect(res.text).not.toContain('tr_123');
    expect(res.text).not.toContain('route="/metrics"');
    expect(res.text).toContain('argus_queue_jobs{queue="mail",state="waiting"} 3');
    expect(res.text).toContain('argus_queue_jobs{queue="order-timers",state="failed"} 1');
    expect(res.text).toContain('argus_process_cpu_user_seconds_total');
    await app.close();
  });

  it('anahtarsız: üretimde kapalı, geliştirmede açık; Redis yoksa kuyruk metriği boş', async () => {
    const prod = await boot({ METRICS_TOKEN: '', NODE_ENV: 'production' });
    await request(prod.getHttpServer()).get('/metrics').expect(404);
    await prod.close();
    const dev = await boot({ METRICS_TOKEN: '', NODE_ENV: 'development' }, fakeRedis(true));
    const res = await request(dev.getHttpServer()).get('/metrics').expect(200);
    expect(res.text).not.toContain('argus_queue_jobs{');
    await dev.close();
  });
});
