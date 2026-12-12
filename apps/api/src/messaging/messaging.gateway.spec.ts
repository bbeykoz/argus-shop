import { encodeId } from '@argus/types';
import { HttpStatus } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import { testEnv } from '../test-env.js';
import { MAX_WATCHED, MessagingGateway, TYPING_INTERVAL_MS } from './messaging.gateway.js';

const SELLER = '0193a5b2-7c1e-7f00-8a00-000000000001';
const BUYER = '0193a5b2-7c1e-7f00-8a00-000000000002';
const auth = { userId: BUYER, publicId: encodeId('BG', BUYER), market: 'BG', sessionId: 's' };
const conversation = { id: 'c', sellerId: SELLER, buyerMarket: 'BG', buyerId: BUYER };

function setup(options: { blocked?: boolean; adapter?: unknown; cors?: string } = {}) {
  const publisher = { toUser: vi.fn(), attach: vi.fn(), detach: vi.fn() };
  const presence = {
    status: vi.fn(async () => ({ online: true, lastSeenAt: null })),
    connected: vi.fn(),
    disconnected: vi.fn(),
    start: vi.fn(),
  };
  const conversations = {
    locate: vi.fn(async (_a: unknown, id: string) => {
      if (id === 'tr_missing') {
        throw new AppException('messaging.errors.conversationNotFound', HttpStatus.NOT_FOUND);
      }
      if (id === 'tr_broken') throw new Error('db');
      return { market: 'TR', side: 'BUYER', conversation };
    }),
  };
  const blocks = {
    between: vi.fn(async () => ({ byA: false, byB: options.blocked ?? false })),
  };
  const tickets = { redeem: vi.fn(async (t: unknown) => (t === 'good' ? auth : null)) };
  const revocations = { isRevoked: vi.fn(async () => false) };
  const gateway = new MessagingGateway(
    { httpAdapter: options.adapter } as never,
    testEnv(options.cors ? { CORS_ORIGINS: options.cors } : {}),
    publisher as never,
    tickets as never,
    revocations as never,
    presence as never,
    conversations as never,
    blocks as never,
  );
  const socket = {
    data: { auth, watched: new Map() },
    handshake: { auth: {} as Record<string, unknown> },
    join: vi.fn(async () => undefined),
    leave: vi.fn(async () => undefined),
  };
  return { gateway, socket, publisher, presence, revocations };
}

describe('MessagingGateway', () => {
  it('HTTP sunucusu yoksa (CLI, iş kuyruğu) başlamaz', async () => {
    const { gateway, publisher } = setup();
    gateway.onApplicationBootstrap();
    await gateway.onApplicationShutdown();
    expect(publisher.attach).not.toHaveBeenCalled();
  });

  it('sohbeti izler: karşı tarafın çevrimiçi durumu ve odası', async () => {
    const { gateway, socket } = setup();
    const ack = await gateway.watch(socket as never, { conversationId: 'tr_c' });
    expect(ack).toEqual({ ok: true, online: true, lastSeenAt: null });
    expect(socket.join).toHaveBeenCalledWith(`p:${encodeId('TR', SELLER)}`);
  });

  it('engelli sohbette durum ve yazıyor paylaşılmaz', async () => {
    const { gateway, socket, publisher } = setup({ blocked: true });
    expect(await gateway.watch(socket as never, { conversationId: 'tr_c' })).toEqual({
      ok: true,
      online: false,
      lastSeenAt: null,
    });
    expect(socket.join).not.toHaveBeenCalled();
    gateway.typing(socket as never, { conversationId: 'tr_c' });
    expect(publisher.toUser).not.toHaveBeenCalled();
  });

  it('taraf olmayan, geçersiz veya hatalı istek', async () => {
    const { gateway, socket } = setup();
    expect(await gateway.watch(socket as never, { conversationId: 'tr_missing' })).toEqual({
      ok: false,
      code: 'messaging.errors.conversationNotFound',
    });
    expect(await gateway.watch(socket as never, { conversationId: 1 })).toEqual({
      ok: false,
      code: 'common.errors.validation',
    });
    expect(await gateway.watch(socket as never, { conversationId: 'tr_broken' })).toEqual({
      ok: false,
      code: 'common.errors.unavailable',
    });
  });

  it('yazıyor: yalnızca izlenen sohbette, 2 sn aralıkla, karşı tarafa', async () => {
    const { gateway, socket, publisher } = setup();
    gateway.typing(socket as never, { conversationId: 'tr_c' });
    expect(publisher.toUser).not.toHaveBeenCalled();
    await gateway.watch(socket as never, { conversationId: 'tr_c' });
    gateway.typing(socket as never, { conversationId: 'tr_c' }, 10_000);
    gateway.typing(socket as never, { conversationId: 'tr_c' }, 10_500);
    gateway.typing(socket as never, { conversationId: 'tr_c' }, 10_000 + TYPING_INTERVAL_MS);
    gateway.typing(socket as never, 'bozuk');
    expect(publisher.toUser).toHaveBeenCalledTimes(2);
    expect(publisher.toUser).toHaveBeenCalledWith(encodeId('TR', SELLER), 'typing', {
      conversationId: 'tr_c',
    });
  });

  it('izleme sınırında en eski sohbet bırakılır', async () => {
    const { gateway, socket } = setup();
    for (let n = 0; n <= MAX_WATCHED; n += 1) {
      await gateway.watch(socket as never, { conversationId: `tr_c${n}` });
    }
    expect(socket.data.watched.size).toBe(MAX_WATCHED);
    expect(socket.data.watched.has('tr_c0')).toBe(false);
    // Aynı karşı taraf başka sohbette izlendiği için oda bırakılmaz.
    expect(socket.leave).not.toHaveBeenCalled();
  });

  it('bilet ve oturum iptali denetlenir; Origin listesi uygulanır', async () => {
    const { gateway, socket, revocations } = setup({ cors: 'https://argus.com.tr' });
    const authenticate = (gateway as unknown as Record<string, (s: unknown) => Promise<boolean>>)[
      'authenticate'
    ]!.bind(gateway);
    socket.handshake.auth = { ticket: 'bad' };
    expect(await authenticate(socket)).toBe(false);
    socket.handshake.auth = { ticket: 'good' };
    expect(await authenticate(socket)).toBe(true);
    revocations.isRevoked.mockResolvedValueOnce(true);
    expect(await authenticate(socket)).toBe(false);

    const allowed = (gateway as unknown as Record<string, (r: unknown) => boolean>)[
      'originAllowed'
    ]!.bind(gateway);
    expect(allowed({ headers: { origin: 'https://argus.com.tr' } })).toBe(true);
    expect(allowed({ headers: { origin: 'https://evil.example' } })).toBe(false);
    expect(allowed({ headers: {} })).toBe(true);
  });

  it('bağlantı: kendi adına kullanıcı odası ve çevrimiçi; mağaza adına çalışan odası', () => {
    const { gateway, socket, presence } = setup();
    const handlers = new Map<string, () => void>();
    const on = vi.fn((event: string, fn: () => void) => handlers.set(event, fn));
    const connect = (gateway as unknown as { onConnection(s: unknown): void }).onConnection.bind(
      gateway,
    );
    connect({ ...socket, on });
    expect(socket.join).toHaveBeenLastCalledWith([`u:${auth.publicId}`, 's:s']);
    expect(presence.connected).toHaveBeenCalledWith(auth.publicId);
    handlers.get('disconnect')!();
    expect(presence.disconnected).toHaveBeenCalledTimes(1);

    const delegated = { ...auth, actorId: SELLER };
    connect({ ...socket, data: { auth: delegated, watched: new Map() }, on });
    expect(socket.join).toHaveBeenLastCalledWith([
      `d:${auth.publicId}`,
      `d:${auth.publicId}:${SELLER}`,
      's:s',
    ]);
    expect(presence.connected).toHaveBeenCalledTimes(1);
    handlers.get('disconnect')!();
    expect(presence.disconnected).toHaveBeenCalledTimes(1);
  });
});
