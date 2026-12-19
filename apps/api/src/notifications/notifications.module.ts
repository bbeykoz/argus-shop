import { Global, Module } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import { DevPushProvider } from './dev-push.provider.js';
import { ExpoPushProvider } from './expo-push.provider.js';
import { NotificationDeliveryService } from './notification-delivery.service.js';
import { DevicesController, NotificationsController } from './notifications.controller.js';
import { NotificationsQueue } from './notifications.queue.js';
import { NotificationsService } from './notifications.service.js';
import { NotificationPreferencesService } from './preferences.service.js';
import { PushProvider } from './push.provider.js';

/** `PUSH_PROVIDER` değeri → sağlayıcı (ADR-0072). */
const PUSH_PROVIDERS: Record<Env['PUSH_PROVIDER'], (env: Env) => PushProvider> = {
  dev: () => new DevPushProvider(),
  expo: (env) => new ExpoPushProvider(env.EXPO_ACCESS_TOKEN),
};

/**
 * Bildirim merkezi (Faz 4e). Global: mesajlaşma, favoriler, kayıtlı aramalar ve kimlik akışı
 * `NotificationsService` ile bildirim üretir.
 */
@Global()
@Module({
  controllers: [NotificationsController, DevicesController],
  providers: [
    NotificationsService,
    NotificationDeliveryService,
    NotificationsQueue,
    NotificationPreferencesService,
    {
      provide: PushProvider,
      inject: [ENV],
      useFactory: (env: Env) => PUSH_PROVIDERS[env.PUSH_PROVIDER](env),
    },
  ],
  exports: [NotificationsService, NotificationDeliveryService, PushProvider],
})
export class NotificationsModule {}
