import { encodeId } from '@argus/types';
import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../auth/auth.types.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import {
  DevLiveChatProvider,
  identityHash,
  NoLiveChatProvider,
  type LiveChatProvider,
} from './live-chat.provider.js';
import { LiveChatService } from './live-chat.service.js';

const USER = '0190a000-0000-7000-8000-000000000001';
const auth = { userId: USER, market: 'TR', sessionId: 's' } as AuthUser;
// 2027-02-10 Çarşamba 12:00 İstanbul (çalışma saati), 21:00 İstanbul (kapalı).
const open = new Date('2027-02-10T09:00:00Z');
const closed = new Date('2027-02-10T18:00:00Z');

function service(provider: LiveChatProvider, user: unknown = { locale: 'tr', profile: null }) {
  const db = { user: { findUnique: vi.fn(async () => user) } };
  const databases = { db: () => db } as unknown as DatabaseRouter;
  return new LiveChatService(databases, provider);
}

describe('LiveChatService', () => {
  it('çalışma saatinde pencere ayarını ve kimlik imzasını verir', async () => {
    const result = await service(new DevLiveChatProvider('x'.repeat(32)), {
      locale: 'tr',
      profile: { displayName: 'Ayşe' },
    }).status(auth, open);
    expect(result.available).toBe(true);
    expect(result.widget).toMatchObject({
      provider: 'dev',
      scriptUrl: null,
      user: {
        userId: encodeId('TR', USER),
        name: 'Ayşe',
        locale: 'tr',
        hash: identityHash('x'.repeat(32), encodeId('TR', USER)),
      },
    });
    expect(result.hours).toMatchObject({ from: '09:00', to: '18:00', timeZone: 'Europe/Istanbul' });
  });

  it('saat dışında pencere verilmez', async () => {
    const result = await service(new DevLiveChatProvider()).status(auth, closed);
    expect(result).toMatchObject({ available: false, reason: 'outsideHours', widget: null });
  });

  it('araç kapalıysa veya kullanıcı yoksa kapalı', async () => {
    expect(await service(new NoLiveChatProvider()).status(auth, open)).toMatchObject({
      available: false,
      reason: 'disabled',
    });
    expect(await service(new DevLiveChatProvider(), null).status(auth, open)).toMatchObject({
      available: false,
      reason: 'disabled',
    });
  });

  it('imza kullanıcıya özgü ve anahtara bağlı', () => {
    expect(identityHash('a'.repeat(32), 'tr_1')).not.toBe(identityHash('a'.repeat(32), 'tr_2'));
    expect(identityHash('a'.repeat(32), 'tr_1')).not.toBe(identityHash('b'.repeat(32), 'tr_1'));
    expect(
      new DevLiveChatProvider().widget({ userId: 'tr_1', name: null, locale: 'en' }).user.hash,
    ).toMatch(/^[0-9a-f]{64}$/);
  });
});
