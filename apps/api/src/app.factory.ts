import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import type { Env } from './config/env.js';

/** Güvenlik ve altyapı ayarlarını uygular; main.ts ve e2e testleri aynı kurulumu kullanır. */
export function configureApp(app: NestExpressApplication, env: Env): NestExpressApplication {
  app.useLogger(app.get(Logger));
  app.use(helmet());
  app.disable('x-powered-by');
  // Ters vekil (load balancer) arkasında gerçek istemci IP'si rate limit için gerekir.
  app.set('trust proxy', env.NODE_ENV === 'production' ? 1 : false);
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
  });
  return configureApp(app, env);
}
