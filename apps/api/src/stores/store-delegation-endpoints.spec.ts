import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DELEGABLE, type DelegableMeta } from './store-delegation.js';

const SRC = fileURLToPath(new URL('..', import.meta.url));

function controllerFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : controllerFiles(path);
    return entry.name.endsWith('.controller.ts') ? [path] : [];
  });
}

/**
 * Mağaza adına kullanılabilen uçların tam listesi (ADR-0058). Çalışan yalnızca ilan ve mesaj
 * yönetebilir; sipariş, para, abonelik ve mağaza ayarı sahipte kalır. Bu listeye uç eklemek
 * bilinçli bir yetki kararıdır.
 */
const EXPECTED = [
  'ConversationsController.detail',
  'ConversationsController.inbox',
  'ConversationsController.messages',
  'ConversationsController.offer:offer.created',
  'ConversationsController.photo:message.photo_sent',
  'ConversationsController.photoUpload',
  'ConversationsController.read',
  'ConversationsController.report:message.reported',
  'ConversationsController.send:message.sent',
  'ConversationsController.unread',
  'MyListingVideoController.register:listing.video_added',
  'MyListingVideoController.remove:listing.video_removed',
  'MyListingVideoController.upload',
  'MyListingVideoController.view',
  'MyListingsController.activate:listing.activated',
  'MyListingsController.counts',
  'MyListingsController.create:listing.created',
  'MyListingsController.deactivate:listing.deactivated',
  'MyListingsController.mine',
  'MyListingsController.own',
  'MyListingsController.photoOrder:listing.photos_reordered',
  'MyListingsController.photoRegister:listing.photo_added',
  'MyListingsController.photoRemove:listing.photo_removed',
  'MyListingsController.photoUpload',
  'MyListingsController.publish:listing.published',
  'MyListingsController.remove:listing.deleted',
  'MyListingsController.renew:listing.renewed',
  'MyListingsController.sold:listing.sold',
  'MyListingsController.update:listing.updated',
  'OffersController.accept:offer.accepted',
  'OffersController.reject:offer.rejected',
  'OffersController.withdraw:offer.withdrawn',
  'RealtimeController.ticket',
];

describe('mağaza adına kullanılabilen uçlar', () => {
  // Tüm denetleyici dosyalarını içe aktarır: paralel ve kapsamlı koşuda 5 sn'yi aşabiliyordu.
  it(
    'yalnızca ilan ve mesaj uçları; yazma işlemleri etkinlik kaydına girer',
    { timeout: 30_000 },
    async () => {
      const found: string[] = [];
      for (const file of controllerFiles(SRC)) {
        const module = (await import(file)) as Record<string, unknown>;
        for (const value of Object.values(module)) {
          if (typeof value !== 'function' || !value.prototype) continue;
          const target = value as { name: string; prototype: Record<string, unknown> };
          if (Reflect.getMetadata(DELEGABLE, target)) {
            found.push(`${target.name} (sınıf düzeyi): ${relative(SRC, file)}`);
          }
          for (const name of Object.getOwnPropertyNames(target.prototype)) {
            const handler = target.prototype[name];
            if (name === 'constructor' || typeof handler !== 'function') continue;
            const meta = Reflect.getMetadata(DELEGABLE, handler) as DelegableMeta | undefined;
            if (meta) found.push(`${target.name}.${name}${meta.action ? `:${meta.action}` : ''}`);
          }
        }
      }
      expect(found.sort()).toEqual(EXPECTED);
    },
  );
});
