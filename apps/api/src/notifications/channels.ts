import {
  getMarketConfig,
  NOTIFICATION_TYPES,
  type NotificationCategory,
  type NotificationChannel,
  type NotificationType,
} from '@argus/config';
import type { Market } from '@argus/types';
import type { NotificationChannel as DbChannel } from '../generated/prisma/client.js';

export const DB_CHANNEL: Record<NotificationChannel, DbChannel> = {
  inApp: 'IN_APP',
  email: 'EMAIL',
  sms: 'SMS',
  push: 'PUSH',
};

export const isNotificationType = (value: string): value is NotificationType =>
  Object.hasOwn(NOTIFICATION_TYPES, value);

export const categoryOf = (type: NotificationType): NotificationCategory =>
  NOTIFICATION_TYPES[type];

export interface PreferenceRow {
  readonly category: string;
  readonly channel: DbChannel;
  readonly enabled: boolean;
}

/**
 * Kategorinin açık kanalları: kilitli kanallar her zaman, diğerleri kullanıcının tercihi (yoksa
 * market varsayılanı). Seçilebilir olmayan kanal tercihte olsa da dönmez.
 */
export function enabledChannels(
  market: Market,
  category: NotificationCategory,
  prefs: readonly PreferenceRow[],
): NotificationChannel[] {
  const config = getMarketConfig(market).notifications.categories[category];
  return config.available.filter((channel) => {
    if (config.locked.includes(channel)) return true;
    const pref = prefs.find((p) => p.category === category && p.channel === DB_CHANNEL[channel]);
    return pref?.enabled ?? config.defaults.includes(channel);
  });
}

const minutes = (clock: string) => {
  const [h, m] = clock.split(':').map(Number) as [number, number];
  return h * 60 + m;
};

/**
 * Sessiz saatteyse bitiş anı, değilse null. Saat marketin saat diliminde okunur; aralık gece
 * yarısını aşabilir (22:00–08:00). Başlangıç ve bitiş eşitse sessiz saat yoktur.
 */
export function quietUntil(
  now: Date,
  timeZone: string,
  quiet: { readonly start: string; readonly end: string },
): Date | null {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const part = (type: 'hour' | 'minute') => Number(parts.find((p) => p.type === type)?.value);
  const current = part('hour') * 60 + part('minute');
  const start = minutes(quiet.start);
  const end = minutes(quiet.end);
  const inside =
    start <= end ? current >= start && current < end : current >= start || current < end;
  if (!inside) return null;
  const wait = (end - current + 1440) % 1440;
  const at = new Date(now.getTime() + wait * 60_000);
  at.setUTCSeconds(0, 0);
  return at;
}
