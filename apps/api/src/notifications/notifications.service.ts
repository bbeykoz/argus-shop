import { getMarketConfig, type NotificationChannel, type NotificationType } from '@argus/config';
import {
  decodeId,
  encodeId,
  SERVER_EVENTS,
  type Market,
  type NotificationEvent,
  type NotificationReadEvent,
  type NotificationView,
} from '@argus/types';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { categoryOf, DB_CHANNEL, enabledChannels, quietUntil } from './channels.js';
import { NOTIFIABLE_STATUSES } from './notification-delivery.service.js';
import { notificationView, type NotificationData } from './notification-render.js';
import { NotificationsQueue } from './notifications.queue.js';

/** Bildirim alıcısı: kullanıcının kendi marketi ve kimliği. */
export interface Recipient {
  readonly market: Market;
  readonly userId: string;
}

export interface NotifyInput {
  readonly type: NotificationType;
  readonly data: NotificationData;
  /**
   * Aynı grup (ör. sohbet) için `since` anından (alıcının son okuması) beri e-posta veya push
   * gittiyse ya da bekliyorsa yenisi oluşturulmaz: okunana kadar tek e-posta.
   */
  readonly group?: { readonly key: string; readonly since: Date | null };
  readonly now?: Date;
}

export const NOTIFICATIONS_PAGE = 20;
const GROUPED_CHANNELS: readonly NotificationChannel[] = ['email', 'push'];

const notFound = () => new AppException('notifications.errors.notFound', HttpStatus.NOT_FOUND);

/**
 * Bildirim merkezi (Faz 4e, ADR-0028). Bildirim alıcının marketinde tutulur. Kanallar market
 * varsayılanı ve kullanıcı tercihiyle seçilir; uygulama içi bildirim gerçek zamanlı kanala
 * yayınlanır, diğer kanallar outbox kaydı ve kuyrukla gider.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly queue: NotificationsQueue,
    private readonly realtime: RealtimePublisher,
  ) {}

  /** Bildirim üretir; kanal yoksa veya hesap kapalıysa null. */
  async notify(recipient: Recipient, input: NotifyInput): Promise<string | null> {
    const { market, userId } = recipient;
    const db = this.databases.db(market);
    const user = await db.user.findUnique({
      where: { id: userId },
      select: { status: true, emailVerifiedAt: true, phoneVerifiedAt: true },
    });
    if (!user || !NOTIFIABLE_STATUSES.includes(user.status)) return null;
    const category = categoryOf(input.type);
    const prefs = await db.notificationPreference.findMany({ where: { userId, category } });
    let channels = enabledChannels(market, category, prefs);
    // Güvenlik e-postasını akışın kendisi (giriş, şifre değişikliği) hemen gönderir.
    if (category === 'security') channels = channels.filter((c) => c === 'inApp');
    if (channels.includes('email') && !user.emailVerifiedAt) {
      channels = channels.filter((c) => c !== 'email');
    }
    if (channels.includes('sms') && !user.phoneVerifiedAt) {
      channels = channels.filter((c) => c !== 'sms');
    }
    if (channels.includes('push') && (await db.pushDevice.count({ where: { userId } })) === 0) {
      channels = channels.filter((c) => c !== 'push');
    }
    if (input.group) channels = await this.ungrouped(db, userId, channels, input.group);
    if (channels.length === 0) return null;

    const now = input.now ?? new Date();
    const inApp = channels.includes('inApp');
    const outbound = channels.filter((c) => c !== 'inApp');
    const { notification, deliveries } = await db.$transaction(async (tx) => {
      const created = await tx.notification.create({
        data: {
          userId,
          type: input.type,
          data: input.data as unknown as Prisma.InputJsonValue,
          inApp,
          createdAt: now,
        },
      });
      const rows = [];
      for (const channel of outbound) {
        rows.push(
          await tx.notificationDelivery.create({
            data: {
              notificationId: created.id,
              userId,
              channel: DB_CHANNEL[channel],
              groupKey: input.group?.key ?? null,
              dueAt: this.dueAt(market, input.type, channel, now),
              createdAt: now,
            },
          }),
        );
      }
      return { notification: created, deliveries: rows };
    });
    for (const delivery of deliveries) {
      await this.queue.enqueue(market, delivery.id, delivery.dueAt.getTime() - now.getTime());
    }
    if (inApp) await this.publish(recipient, notification);
    return notification.id;
  }

  /** Hata bildirimin kaynağını (mesaj gönderme, özet) bozmaz; loglanır. */
  async notifySafely(recipient: Recipient, input: NotifyInput): Promise<void> {
    try {
      await this.notify(recipient, input);
    } catch (error) {
      this.logger.error(`Bildirim oluşturulamadı (${input.type}): ${String(error)}`);
    }
  }

  /**
   * Gönderim zamanı: okunmamış mesaj e-postası market ayarındaki süre kadar bekler; SMS ve push
   * sessiz saatlerde sabaha ertelenir.
   */
  private dueAt(
    market: Market,
    type: NotificationType,
    channel: NotificationChannel,
    now: Date,
  ): Date {
    const config = getMarketConfig(market);
    const base =
      type === 'messageNew' && channel === 'email'
        ? new Date(now.getTime() + config.notifications.messageEmailDelayMinutes * 60_000)
        : now;
    if (channel !== 'sms' && channel !== 'push') return base;
    return quietUntil(base, config.timeZone, config.notifications.quietHours) ?? base;
  }

  private async ungrouped(
    db: ReturnType<DatabaseRouter['db']>,
    userId: string,
    channels: NotificationChannel[],
    group: NonNullable<NotifyInput['group']>,
  ): Promise<NotificationChannel[]> {
    const result: NotificationChannel[] = [];
    for (const channel of channels) {
      if (GROUPED_CHANNELS.includes(channel)) {
        const existing = await db.notificationDelivery.findFirst({
          where: {
            userId,
            channel: DB_CHANNEL[channel],
            groupKey: group.key,
            status: { in: ['PENDING', 'SENT'] },
            ...(group.since ? { createdAt: { gt: group.since } } : {}),
          },
          select: { id: true },
        });
        if (existing) continue;
      }
      result.push(channel);
    }
    return result;
  }

  private async publish(
    recipient: Recipient,
    row: Parameters<typeof notificationView>[1],
  ): Promise<void> {
    const notification = notificationView(recipient.market, row);
    if (!notification) return;
    const unread = await this.unreadCount(recipient);
    this.realtime.toUser(encodeId(recipient.market, recipient.userId), SERVER_EVENTS.notification, {
      notification,
      unread,
    } satisfies NotificationEvent);
  }

  // --- Kullanıcı uçları ----------------------------------------------------------------------

  async list(
    auth: AuthUser,
    before?: string,
  ): Promise<{ items: NotificationView[]; nextBefore: string | null; unread: number }> {
    const cursor = before ? this.ownId(auth, before) : null;
    const rows = await this.databases.db(auth.market).notification.findMany({
      where: { userId: auth.userId, inApp: true, ...(cursor ? { id: { lt: cursor } } : {}) },
      orderBy: { id: 'desc' },
      take: NOTIFICATIONS_PAGE + 1,
    });
    const page = rows.slice(0, NOTIFICATIONS_PAGE);
    const items = page
      .map((row) => notificationView(auth.market, row))
      .filter((v): v is NotificationView => v !== null);
    const last = page.at(-1);
    return {
      items,
      nextBefore: rows.length > NOTIFICATIONS_PAGE && last ? encodeId(auth.market, last.id) : null,
      unread: await this.unreadCount(auth),
    };
  }

  async unread(auth: AuthUser): Promise<{ notifications: number }> {
    return { notifications: await this.unreadCount(auth) };
  }

  async markRead(auth: AuthUser, publicId: string, now = new Date()): Promise<void> {
    const id = this.ownId(auth, publicId);
    if (!id) throw notFound();
    const db = this.databases.db(auth.market);
    const { count } = await db.notification.updateMany({
      where: { id, userId: auth.userId, readAt: null },
      data: { readAt: now },
    });
    if (count === 0) {
      const exists = await db.notification.findFirst({
        where: { id, userId: auth.userId },
        select: { id: true },
      });
      if (!exists) throw notFound();
      return;
    }
    await this.publishRead(auth);
  }

  async markAllRead(auth: AuthUser, now = new Date()): Promise<void> {
    await this.databases.db(auth.market).notification.updateMany({
      where: { userId: auth.userId, inApp: true, readAt: null },
      data: { readAt: now },
    });
    await this.publishRead(auth);
  }

  private async publishRead(auth: AuthUser): Promise<void> {
    this.realtime.toUser(encodeId(auth.market, auth.userId), SERVER_EVENTS.notificationRead, {
      unread: await this.unreadCount(auth),
    } satisfies NotificationReadEvent);
  }

  private unreadCount(recipient: Recipient): Promise<number> {
    return this.databases.db(recipient.market).notification.count({
      where: { userId: recipient.userId, inApp: true, readAt: null },
    });
  }

  /** Kullanıcının kendi marketindeki bildirim kimliği; başka market veya bozuk kimlik null. */
  private ownId(auth: AuthUser, publicId: string): string | null {
    const decoded = decodeId(publicId);
    return decoded && decoded.market === auth.market ? decoded.uuid : null;
  }
}
