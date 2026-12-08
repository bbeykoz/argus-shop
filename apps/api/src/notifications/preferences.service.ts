import {
  getMarketConfig,
  NOTIFICATION_CATEGORIES,
  type NotificationCategory,
  type NotificationChannel,
} from '@argus/config';
import { decodeId, encodeId } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { DB_CHANNEL, enabledChannels } from './channels.js';
import type { PushPlatformName } from './push.provider.js';

export interface PreferenceView {
  readonly category: NotificationCategory;
  readonly channels: readonly {
    readonly channel: NotificationChannel;
    readonly enabled: boolean;
    readonly locked: boolean;
  }[];
}

const badRequest = (key: 'channelUnavailable' | 'channelLocked') =>
  new AppException(`notifications.errors.${key}`, HttpStatus.BAD_REQUEST);

/** Kanal tercihleri (kategori × kanal) ve push cihazları. */
@Injectable()
export class NotificationPreferencesService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly pii: PiiCrypto,
  ) {}

  async get(auth: AuthUser) {
    const db = this.databases.db(auth.market);
    const [prefs, user, devices] = await Promise.all([
      db.notificationPreference.findMany({ where: { userId: auth.userId } }),
      db.user.findUniqueOrThrow({
        where: { id: auth.userId },
        select: { emailVerifiedAt: true, phoneVerifiedAt: true },
      }),
      db.pushDevice.count({ where: { userId: auth.userId } }),
    ]);
    const config = getMarketConfig(auth.market).notifications;
    const categories: PreferenceView[] = NOTIFICATION_CATEGORIES.map((category) => {
      const enabled = enabledChannels(auth.market, category, prefs);
      const { available, locked } = config.categories[category];
      return {
        category,
        channels: available.map((channel) => ({
          channel,
          enabled: enabled.includes(channel),
          locked: locked.includes(channel),
        })),
      };
    });
    return {
      categories,
      quietHours: config.quietHours,
      smsDailyLimit: config.smsDailyLimit,
      emailVerified: user.emailVerifiedAt !== null,
      phoneVerified: user.phoneVerifiedAt !== null,
      pushDevices: devices,
    };
  }

  async set(
    auth: AuthUser,
    input: { category: NotificationCategory; channel: NotificationChannel; enabled: boolean },
  ): Promise<void> {
    const config = getMarketConfig(auth.market).notifications.categories[input.category];
    if (!config.available.includes(input.channel)) throw badRequest('channelUnavailable');
    if (config.locked.includes(input.channel)) throw badRequest('channelLocked');
    const key = {
      userId: auth.userId,
      category: input.category,
      channel: DB_CHANNEL[input.channel],
    };
    await this.databases.db(auth.market).notificationPreference.upsert({
      where: { userId_category_channel: key },
      create: { ...key, enabled: input.enabled },
      update: { enabled: input.enabled },
    });
  }

  /**
   * Push cihazı kaydı. Aynı token başka hesaba bağlıysa bu hesaba taşınır (cihazda hesap
   * değişti). Token şifreli, tekillik özetle.
   */
  async registerDevice(
    auth: AuthUser,
    input: { platform: PushPlatformName; token: string },
    now = new Date(),
  ): Promise<{ id: string }> {
    const tokenHash = this.pii.hash(auth.market, 'pushToken', input.token);
    const device = await this.databases.db(auth.market).pushDevice.upsert({
      where: { tokenHash },
      create: {
        userId: auth.userId,
        platform: input.platform,
        tokenHash,
        tokenEnc: this.pii.encrypt(auth.market, input.token),
      },
      update: { userId: auth.userId, platform: input.platform, lastSeenAt: now },
    });
    return { id: encodeId(auth.market, device.id) };
  }

  async removeDevice(auth: AuthUser, publicId: string): Promise<void> {
    const decoded = decodeId(publicId);
    const { count } =
      decoded?.market === auth.market
        ? await this.databases.db(auth.market).pushDevice.deleteMany({
            where: { id: decoded.uuid, userId: auth.userId },
          })
        : { count: 0 };
    if (count === 0) {
      throw new AppException('notifications.errors.deviceNotFound', HttpStatus.NOT_FOUND);
    }
  }
}
