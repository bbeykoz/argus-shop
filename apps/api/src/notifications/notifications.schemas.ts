import { NOTIFICATION_CATEGORIES, NOTIFICATION_CHANNELS } from '@argus/config';
import { z } from 'zod';

export const preferenceSchema = z.strictObject({
  category: z.enum(NOTIFICATION_CATEGORIES),
  channel: z.enum(NOTIFICATION_CHANNELS),
  enabled: z.boolean(),
});

/** FCM/APNs tokenları birkaç yüz karakterdir; Web Push aboneliği JSON olarak gelir. */
export const deviceSchema = z.strictObject({
  platform: z.enum(['IOS', 'ANDROID', 'WEB']),
  token: z.string().trim().min(16).max(4096),
});
