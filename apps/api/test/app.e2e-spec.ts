import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from '../src/app.factory.js';
import { AppModule } from '../src/app.module.js';
import { DatabaseRouter } from '../src/infra/database-router.js';
import { RedisService } from '../src/infra/redis.service.js';
import { testEnv } from '../src/test-env.js';

/**
 * Uygulamayı gerçek HTTP katmanıyla (helmet, middleware, guard, filtre) ayağa kaldırır.
 * Veritabanı ve Redis sahte; arama/S3 için fetch taklit edilir. Gerçek servislerle duman testi
 * CI'daki `compose-smoke` işinde yapılır.
 */
describe('API (e2e)', () => {
  let app: NestExpressApplication;
  const databases = { ping: vi.fn(async (_market: string) => undefined), onModuleDestroy: vi.fn() };
  const redis = { ping: vi.fn(async () => undefined), onModuleDestroy: vi.fn() };

  beforeAll(async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 200 })),
    );
    const env = testEnv({ THROTTLE_LIMIT: '1000' });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(env)] })
      .overrideProvider(DatabaseRouter)
      .useValue(databases)
      .overrideProvider(RedisService)
      .useValue(redis)
      .compile();
    app = configureApp(moduleRef.createNestApplication<NestExpressApplication>(), env);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    vi.unstubAllGlobals();
  });

  it('GET /health → 200', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body.status).toBe('ok');
  });

  it('güvenlik başlıkları ve istek kimliği', async () => {
    const res = await request(app.getHttpServer()).get('/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    // Varsayılan: hiçbir önbellekte tutulmaz (ADR-0077).
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-request-id']).toMatch(/^[\w-]{8,64}$/);
  });

  it('güvensiz istek kimliğini yeniler', async () => {
    const res = await request(app.getHttpServer())
      .get('/health')
      .set('x-request-id', 'bad id <script>INJECT');
    expect(res.headers['x-request-id']).not.toContain('INJECT');
  });

  it('GET /health/ready → tüm bağımlılıklar up', async () => {
    const res = await request(app.getHttpServer()).get('/health/ready').expect(200);
    expect(Object.keys(res.body.info)).toEqual([
      'database_tr',
      'database_bg',
      'redis',
      'search',
      'storage',
    ]);
  });

  it('GET /health/ready → bağımlılık kapalıysa 503', async () => {
    databases.ping.mockImplementation(async (market) => {
      if (market === 'BG') throw new Error('ECONNREFUSED');
    });
    const res = await request(app.getHttpServer()).get('/health/ready').expect(503);
    databases.ping.mockReset();
    expect(res.body.error.database_bg).toEqual({ status: 'down', message: 'ECONNREFUSED' });
    expect(res.body.info.database_tr).toEqual({ status: 'up' });
  });

  it('GET /v1/hello — TR alan adı', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/hello')
      .set('Host', 'tr.localhost')
      .expect(200);
    expect(res.body).toMatchObject({ market: 'TR', locale: 'tr', currency: 'TRY' });
    expect(res.body.message).toBe('Merhaba dünya! Türkiye pazarına hoş geldin.');
    expect(res.headers['content-language']).toBe('tr');
  });

  it('GET /v1/hello — BG alan adı, EUR', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/hello')
      .set('Host', 'bg.localhost')
      .expect(200);
    expect(res.body).toMatchObject({ market: 'BG', locale: 'bg', currency: 'EUR' });
  });

  it('GET /v1/hello — BG marketinde Türkçe (Accept-Language)', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/hello')
      .set('Host', 'bg.localhost')
      .set('Accept-Language', 'tr-TR,tr;q=0.9')
      .expect(200);
    expect(res.body.message).toBe('Merhaba dünya! Bulgaristan pazarına hoş geldin.');
  });

  it('korumalı uç token olmadan 401, isteğin dilinde', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/me')
      .set('Host', 'bg.localhost')
      .expect(401);
    expect(res.headers['www-authenticate']).toBe('Bearer');
    expect(res.body).toEqual({
      statusCode: 401,
      code: 'common.errors.unauthorized',
      message: 'Трябва да влезете в профила си, за да продължите.',
    });
  });

  it('sahte veya bozuk token reddedilir', async () => {
    for (const header of ['Bearer abc', 'Bearer a.b.c', 'Basic Zm9vOmJhcg==']) {
      await request(app.getHttpServer()).get('/v1/me').set('Authorization', header).expect(401);
    }
  });

  it('doğrulama hatası alan ve kod döner, değeri yansıtmaz', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/auth/register')
      .send({ email: 'gecersiz<script>', password: 'kisa', acceptTerms: false, extra: 1 })
      .expect(400);
    expect(res.body.code).toBe('common.errors.validation');
    expect(res.body.message).toBe('Gönderilen bilgiler geçersiz.');
    expect(res.body.fields.map((f: { field: string }) => f.field).sort()).toEqual([
      '(body)',
      'acceptTerms',
      'displayName',
      'email',
      'password',
    ]);
    expect(JSON.stringify(res.body)).not.toContain('<script>');
  });

  it('bilinmeyen rota → 404', async () => {
    await request(app.getHttpServer()).get('/yok').expect(404);
  });
});
