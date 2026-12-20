import { Controller, Get, Header, HttpStatus, Post } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppException } from './app.exception.js';
import {
  CACHE_VARY,
  CacheControlInterceptor,
  CachePublic,
  noStoreByDefault,
  publicCacheHeader,
} from './cache-control.js';

@CachePublic('search')
@Controller('cached')
class CachedController {
  @Get()
  list() {
    return { items: [] };
  }

  @CachePublic('places')
  @Get('places')
  places() {
    return [];
  }

  @Get('missing')
  missing() {
    throw new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);
  }

  @Post()
  create() {
    return { ok: true };
  }

  @Get('own')
  @Header('Cache-Control', 'private, max-age=5')
  own() {
    return {};
  }
}

@Controller('plain')
class PlainController {
  @Get()
  read() {
    return { secret: true };
  }
}

describe('önbellek başlıkları', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [CachedController, PlainController],
      providers: [{ provide: APP_INTERCEPTOR, useClass: CacheControlInterceptor }],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    app.use(noStoreByDefault);
    await app.init();
  });

  afterAll(() => app.close());

  it('işaretli GET: public, uç profili sınıfınkini ezer, Vary market ve dil', async () => {
    const list = await request(app.getHttpServer()).get('/cached').expect(200);
    expect(list.headers['cache-control']).toBe('public, max-age=30, stale-while-revalidate=120');
    expect(list.headers.vary).toBe(CACHE_VARY);
    expect(CACHE_VARY).toBe('x-argus-market, x-argus-locale, accept-language');
    const places = await request(app.getHttpServer()).get('/cached/places').expect(200);
    expect(places.headers['cache-control']).toBe(publicCacheHeader('places'));
  });

  it('hata, POST ve işaretsiz uç no-store; ucun kendi başlığı geçer', async () => {
    const missing = await request(app.getHttpServer()).get('/cached/missing').expect(404);
    expect(missing.headers['cache-control']).toBe('no-store');
    const created = await request(app.getHttpServer()).post('/cached').expect(201);
    expect(created.headers['cache-control']).toBe('no-store');
    const plain = await request(app.getHttpServer()).get('/plain').expect(200);
    expect(plain.headers['cache-control']).toBe('no-store');
    expect(plain.headers.vary).toBeUndefined();
    const own = await request(app.getHttpServer()).get('/cached/own').expect(200);
    expect(own.headers['cache-control']).toBe('private, max-age=5');
  });

  it('bilinmeyen yol da no-store', async () => {
    const res = await request(app.getHttpServer()).get('/nope').expect(404);
    expect(res.headers['cache-control']).toBe('no-store');
  });
});
