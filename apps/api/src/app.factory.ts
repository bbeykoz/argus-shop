import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { noStoreByDefault } from './common/cache-control.js';
import { edgeClientIp } from './common/client-ip.js';
import { MetricsService } from './metrics/metrics.service.js';
import type { Env } from './config/env.js';

/** Güvenlik ve altyapı ayarlarını uygular; main.ts ve e2e testleri aynı kurulumu kullanır. */
export function configureApp(app: NestExpressApplication, env: Env): NestExpressApplication {
  app.useLogger(app.get(Logger));
  app.use(helmet());
  app.disable('x-powered-by');
  app.use(noStoreByDefault);
  app.use(app.get(MetricsService).middleware);
  // Ters vekil (load balancer, web BFF) arkasında gerçek istemci IP'si rate limit ve giriş
  // kilidi için gerekir. Yalnızca güvenilen ağdan gelen X-Forwarded-For okunur.
  app.set('trust proxy', env.TRUST_PROXY);
  // Cloudflare Tunnel arkasında istemci IP'si kenar başlığından (ADR-0081).
  if (env.CLIENT_IP_HEADER) app.use(edgeClientIp(env.CLIENT_IP_HEADER));
  if (env.NODE_ENV === 'production' && env.TRUST_PROXY === false && !env.CLIENT_IP_HEADER) {
    // Vekil arkasında tüm istekler aynı IP'den gelir: rate limit herkesi birlikte sınırlar.
    app
      .get(Logger)
      .warn(
        'TRUST_PROXY ve CLIENT_IP_HEADER boş: istemci IP olarak soket adresi kullanılıyor (ADR-0081)',
      );
  }
  app.enableCors({
    origin: env.CORS_ORIGINS.length > 0 ? env.CORS_ORIGINS : false,
    credentials: true,
  });
  app.enableShutdownHooks();
  return app;
}

export async function createApp(env: Env): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(env), {
    bufferLogs: true,
    // Ödeme kuruluşu bildirimlerinin imzası ham gövde üzerinden doğrulanır (ADR-0031).
    rawBody: true,
  });
  return configureApp(app, env);
}
