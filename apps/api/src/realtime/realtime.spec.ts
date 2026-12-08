import { encodeId } from '@argus/types';
import type { AuthUser } from '../auth/auth.types.js';
import type { RedisService } from '../infra/redis.service.js';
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
  });

  it.each([undefined, 42, 'kısa', 'x'.repeat(43) + '!'])('geçersiz bilet: %s', async (value) => {
    const { client, redis } = fakeRedis();
    expect(await new RealtimeTicketsService(redis).redeem(value)).toBeNull();
    expect(client.getdel).not.toHaveBeenCalled();
  });
});

describe('PresenceService', () => {
  function setup(elsewhere = 0) {
    const { client, redis } = fakeRedis();
    const publisher = new RealtimePublisher();
    const toRoom = vi.spyOn(publisher, 'toRoom').mockImplementation(() => undefined);
    vi.spyOn(publisher, 'connections').mockResolvedValue(elsewhere);
    return { client, presence: new PresenceService(redis, publisher), toRoom };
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

describe('RealtimePublisher', () => {
  it('sunucu bağlı değilse yayın atlanır', async () => {
    const publisher = new RealtimePublisher();
    expect(publisher.attached).toBe(false);
    publisher.toUser('tr_a', 'x', {});
    publisher.disconnectSessions(['s']);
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
    publisher.disconnectSessions(['s1', 's2']);
    expect(io.in).toHaveBeenCalledWith(['s:s1', 's:s2']);
    expect(disconnectSockets).toHaveBeenCalledWith(true);
    expect(await publisher.connections('tr_a')).toBe(2);
    publisher.detach();
    expect(publisher.attached).toBe(false);
  });
});
