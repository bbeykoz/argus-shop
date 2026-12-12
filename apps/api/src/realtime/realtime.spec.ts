import { encodeId } from '@argus/types';
import type { AuthUser } from '../auth/auth.types.js';
import type { RedisService } from '../infra/redis.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import { PresenceService } from './presence.service.js';
import { RealtimeTicketsService, TICKET_TTL_SECONDS } from './realtime-tickets.service.js';
import { RealtimePublisher } from './realtime.publisher.js';

/** Bilet ve çevrimiçi durumunun kullandığı kadar Redis. */
function fakeRedis() {
  const store = new Map<string, string>();
  const client = {
    store,
    set: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
      return 'OK';
    }),
    getdel: vi.fn(async (key: string) => {
      const value = store.get(key) ?? null;
      store.delete(key);
      return value;
    }),
    mget: vi.fn(async (...keys: string[]) => keys.map((k) => store.get(k) ?? null)),
    multi: vi.fn(() => {
      const ops: (() => void)[] = [];
      const chain = {
        del: (key: string) => (ops.push(() => store.delete(key)), chain),
        set: (key: string, value: string) => (ops.push(() => store.set(key, value)), chain),
        exec: async () => ops.forEach((op) => op()),
      };
      return chain;
    }),
    pipeline: vi.fn(() => {
      const ops: (() => void)[] = [];
      const chain = {
        set: (key: string, value: string) => (ops.push(() => store.set(key, value)), chain),
        exec: async () => ops.forEach((op) => op()),
      };
      return chain;
    }),
  };
  return { client, redis: { ready: vi.fn(async () => client) } as unknown as RedisService };
}

const auth: AuthUser = {
  userId: '0193a5b2-7c1e-7f00-8a00-000000000001',
  publicId: encodeId('TR', '0193a5b2-7c1e-7f00-8a00-000000000001'),
  market: 'TR',
  sessionId: 'sess-1',
};

describe('RealtimeTicketsService', () => {
  it('bilet tek kullanımlıktır; Redis yalnızca özeti tutar', async () => {
    const { client, redis } = fakeRedis();
    const tickets = new RealtimeTicketsService(redis);
    const { ticket, expiresIn } = await tickets.issue(auth);
    expect(expiresIn).toBe(TICKET_TTL_SECONDS);
    expect(ticket).toMatch(/^[\w-]{43}$/);
    expect(client.set).toHaveBeenCalledWith(
      expect.stringMatching(/^rt:ticket:[0-9a-f]{64}$/),
      expect.any(String),
      'EX',
      TICKET_TTL_SECONDS,
    );
    expect([...client.store.keys()].join()).not.toContain(ticket);
    expect(await tickets.redeem(ticket)).toEqual(auth);
    expect(await tickets.redeem(ticket)).toBeNull();

    // Mağaza adına bilet çalışanı taşır (ADR-0058).
    const delegated = { ...auth, actorId: '0193a5b2-7c1e-7f00-8a00-000000000009' };
    const second = await tickets.issue(delegated);
    expect(await tickets.redeem(second.ticket)).toEqual(delegated);
  });

  it.each([undefined, 42, 'kısa', 'x'.repeat(43) + '!'])('geçersiz bilet: %s', async (value) => {
    const { client, redis } = fakeRedis();
    expect(await new RealtimeTicketsService(redis).redeem(value)).toBeNull();
    expect(client.getdel).not.toHaveBeenCalled();
  });
});

describe('PresenceService', () => {
  function setup(elsewhere = 0, hidden: readonly string[] = []) {
    const { client, redis } = fakeRedis();
    const publisher = new RealtimePublisher();
    const toRoom = vi.spyOn(publisher, 'toRoom').mockImplementation(() => undefined);
    vi.spyOn(publisher, 'connections').mockResolvedValue(elsewhere);
    const findUnique = vi.fn(({ where }: { where: { userId: string } }) =>
      Promise.resolve({ showOnlineStatus: !hidden.includes(where.userId) }),
    );
    const databases = { db: () => ({ profile: { findUnique } }) } as unknown as DatabaseRouter;
    return { client, presence: new PresenceService(redis, publisher, databases), toRoom };
  }

  it('ilk bağlantı çevrimiçi, son bağlantı son görülme yazar ve duyurur', async () => {
    const { presence, toRoom } = setup();
    await presence.connected('tr_a');
    await presence.connected('tr_a');
    expect(await presence.status('tr_a')).toEqual({ online: true, lastSeenAt: null });
    expect(toRoom).toHaveBeenCalledTimes(1);
    expect(toRoom).toHaveBeenCalledWith('p:tr_a', 'presence', {
      userId: 'tr_a',
      online: true,
      lastSeenAt: null,
    });

    await presence.disconnected('tr_a');
    expect(toRoom).toHaveBeenCalledTimes(1);
    const at = new Date('2026-12-09T10:00:00Z');
    await presence.disconnected('tr_a', at);
    expect(await presence.status('tr_a')).toEqual({ online: false, lastSeenAt: at.toISOString() });
    expect(toRoom).toHaveBeenLastCalledWith('p:tr_a', 'presence', {
      userId: 'tr_a',
      online: false,
      lastSeenAt: at.toISOString(),
    });
  });

  it('başka API örneğinde bağlantı kaldıysa çevrimdışı sayılmaz', async () => {
    const { presence, toRoom } = setup(1);
    await presence.connected('tr_a');
    await presence.disconnected('tr_a');
    expect(await presence.status('tr_a')).toEqual({ online: true, lastSeenAt: null });
    expect(toRoom).toHaveBeenCalledTimes(1);
  });

  it('sayfa geçişinde kapanış beklerken yeniden bağlanan kullanıcı çevrimiçi kalır', async () => {
    const { presence, toRoom } = setup();
    await presence.connected('tr_a');
    // Kapanış, bağlantı sayımını beklerken yeni soket gelir (sayım henüz 0 döner).
    const closing = presence.disconnected('tr_a');
    await presence.connected('tr_a');
    await closing;
    expect(await presence.status('tr_a')).toEqual({ online: true, lastSeenAt: null });
    expect(toRoom).not.toHaveBeenCalledWith(
      'p:tr_a',
      'presence',
      expect.objectContaining({ online: false }),
    );
  });

  it('yenileme yalnızca bu örnekteki bağlı kullanıcıları kapsar; Redis hatası yutulur', async () => {
    const { client, presence } = setup();
    await presence.refresh();
    expect(client.pipeline).not.toHaveBeenCalled();
    await presence.connected('tr_a');
    await presence.refresh();
    expect(client.pipeline).toHaveBeenCalledTimes(1);
    client.mget.mockRejectedValueOnce(new Error('redis down'));
    expect(await presence.status('tr_a')).toEqual({ online: false, lastSeenAt: null });
    presence.start();
    presence.onModuleDestroy();
  });
});

describe('PresenceService: gizli çevrimiçi durumu', () => {
  const UUID = '0193a5b2-7c1e-7f00-8a00-000000000042';
  const ID = `tr_${UUID}`;
  function setup(hidden: boolean) {
    const { redis } = fakeRedis();
    const publisher = new RealtimePublisher();
    const toRoom = vi.spyOn(publisher, 'toRoom').mockImplementation(() => undefined);
    vi.spyOn(publisher, 'connections').mockResolvedValue(0);
    const profile = { showOnlineStatus: !hidden };
    const databases = {
      db: () => ({ profile: { findUnique: () => Promise.resolve(profile) } }),
    } as unknown as DatabaseRouter;
    return { presence: new PresenceService(redis, publisher, databases), toRoom, profile };
  }

  it('gizleyen kullanıcı çevrimdışı ve son görülmesiz görünür; bağlantısı duyurulmaz', async () => {
    const { presence, toRoom } = setup(true);
    await presence.connected(ID);
    expect(await presence.status(ID)).toEqual({ online: false, lastSeenAt: null });
    await presence.disconnected(ID);
    expect(await presence.status(ID)).toEqual({ online: false, lastSeenAt: null });
    expect(toRoom).not.toHaveBeenCalled();
  });

  it('ayar değişince izleyenlere yeni görünen durum duyurulur', async () => {
    const { presence, toRoom, profile } = setup(false);
    await presence.connected(ID);
    profile.showOnlineStatus = false;
    await presence.visibilityChanged(ID, false);
    expect(toRoom).toHaveBeenLastCalledWith(`p:${ID}`, 'presence', {
      userId: ID,
      online: false,
      lastSeenAt: null,
    });
    profile.showOnlineStatus = true;
    await presence.visibilityChanged(ID, true);
    expect(toRoom).toHaveBeenLastCalledWith(`p:${ID}`, 'presence', {
      userId: ID,
      online: true,
      lastSeenAt: null,
    });
    expect(await presence.status(ID)).toEqual({ online: true, lastSeenAt: null });
  });
});

describe('RealtimePublisher', () => {
  it('sunucu bağlı değilse yayın atlanır', async () => {
    const publisher = new RealtimePublisher();
    expect(publisher.attached).toBe(false);
    publisher.toUser('tr_a', 'x', {});
    publisher.disconnectSessions(['s']);
    publisher.disconnectMember('tr_a', 'emp');
    expect(await publisher.connections('tr_a')).toBe(0);
  });

  it('oda adlarıyla yayınlar ve oturum bağlantılarını keser', async () => {
    const emit = vi.fn();
    const disconnectSockets = vi.fn();
    const io = {
      to: vi.fn(() => ({ emit })),
      in: vi.fn(() => ({ disconnectSockets, fetchSockets: async () => [{}, {}] })),
    };
    const publisher = new RealtimePublisher();
    publisher.attach(io as never);
    publisher.toUser('tr_a', 'message:new', { a: 1 });
    expect(io.to).toHaveBeenCalledWith('u:tr_a');
    expect(emit).toHaveBeenCalledWith('message:new', { a: 1 });
    // Satıcı tarafı olay mağaza çalışanlarına da (ADR-0058).
    publisher.toUser('tr_a', 'message:new', { a: 2 }, true);
    expect(io.to).toHaveBeenLastCalledWith(['u:tr_a', 'd:tr_a']);
    publisher.disconnectMember('tr_a', 'emp');
    expect(io.in).toHaveBeenCalledWith('d:tr_a:emp');
    publisher.disconnectSessions(['s1', 's2']);
    expect(io.in).toHaveBeenCalledWith(['s:s1', 's:s2']);
    expect(disconnectSockets).toHaveBeenCalledWith(true);
    expect(await publisher.connections('tr_a')).toBe(2);
    publisher.detach();
    expect(publisher.attached).toBe(false);
  });
});
