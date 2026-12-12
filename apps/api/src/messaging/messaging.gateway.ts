import type { IncomingMessage } from 'node:http';
import { CLIENT_EVENTS, encodeId, REALTIME_PATH, SERVER_EVENTS, type WatchAck } from '@argus/types';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { createAdapter } from '@socket.io/redis-adapter';
import { Redis } from 'ioredis';
import { Server, type Socket } from 'socket.io';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { SessionRevocationService } from '../auth/session-revocation.service.js';
import { AppException } from '../common/app.exception.js';
import { ENV, type Env } from '../config/env.js';
import { PresenceService } from '../realtime/presence.service.js';
import { RealtimeTicketsService } from '../realtime/realtime-tickets.service.js';
import {
  delegateRoom,
  memberRoom,
  presenceRoom,
  RealtimePublisher,
  sessionRoom,
  userRoom,
} from '../realtime/realtime.publisher.js';
import { BlocksService } from './blocks.service.js';
import { otherSide, partyOf } from './conversation-access.js';
import { ConversationsService } from './conversations.service.js';

/** Bir bağlantının aynı anda izleyebileceği en fazla sohbet. */
export const MAX_WATCHED = 50;
/** Aynı sohbette "yazıyor" en çok bu aralıkla iletilir. */
export const TYPING_INTERVAL_MS = 2_000;

const conversationPayload = z.object({ conversationId: z.string().min(4).max(80) });

interface Watch {
  readonly counterpart: string;
  readonly blocked: boolean;
  typingAt: number;
}

interface SocketData {
  auth: AuthUser;
  watched: Map<string, Watch>;
}

type ArgusSocket = Socket<
  Record<string, (...args: never[]) => void>,
  Record<string, (...args: never[]) => void>,
  Record<string, never>,
  SocketData
>;

/**
 * Mesajlaşmanın gerçek zamanlı kanalı (Faz 4c, ADR-0026). Socket.IO, API'nin HTTP sunucusuna
 * `/v1/realtime` yolunda bağlanır; yalnızca WebSocket. Kimlik tek kullanımlık biletle
 * doğrulanır; iptal edilen oturumun bağlantısı kesilir. Redis adaptörü olayları bütün API
 * örneklerine dağıtır. Kalıcı durum (ileti, okundu) REST'tedir; burada yalnızca bildirim akar.
 */
@Injectable()
export class MessagingGateway implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(MessagingGateway.name);
  private io: Server | null = null;
  private redisClients: Redis[] = [];

  constructor(
    private readonly adapterHost: HttpAdapterHost,
    @Inject(ENV) private readonly env: Env,
    private readonly publisher: RealtimePublisher,
    private readonly tickets: RealtimeTicketsService,
    private readonly revocations: SessionRevocationService,
    private readonly presence: PresenceService,
    private readonly conversations: ConversationsService,
    private readonly blocks: BlocksService,
  ) {}

  onApplicationBootstrap(): void {
    const httpServer: unknown = this.adapterHost.httpAdapter?.getHttpServer();
    if (!httpServer) return;
    const io = new Server(httpServer as never, {
      path: REALTIME_PATH,
      transports: ['websocket'],
      serveClient: false,
      maxHttpBufferSize: 10_000,
      allowRequest: (req, callback) => callback(null, this.originAllowed(req)),
    });
    const pub = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null });
    const sub = pub.duplicate();
    for (const client of [pub, sub]) {
      // Adaptör `subscribe`/`publish` sözlerini beklemez. Bağlantı kapanınca (ör. kapanışta Redis
      // yokken) ioredis bekleyen komutları reddeder; sahipsiz red süreci düşürmesin diye her söze
      // boş bir yakalayıcı eklenir. Sözü bekleyen çağıran hatayı yine alır.
      const send = client.sendCommand.bind(client);
      client.sendCommand = ((...args: Parameters<typeof send>) => {
        const result = send(...args);
        if (result instanceof Promise) result.catch(() => undefined);
        return result;
      }) as typeof client.sendCommand;
      // Redis yokken ioredis sürekli yeniden dener: kesinti başına tek uyarı.
      let reported = false;
      client.on('error', (error) => {
        if (reported) return;
        reported = true;
        this.logger.warn(`Realtime Redis: ${String(error)}`);
      });
      client.on('ready', () => {
        reported = false;
      });
    }
    this.redisClients = [pub, sub];
    io.adapter(createAdapter(pub, sub));
    io.use((socket, next) => {
      void this.authenticate(socket as ArgusSocket).then(
        (ok) => next(ok ? undefined : new Error('unauthorized')),
        () => next(new Error('unauthorized')),
      );
    });
    io.on('connection', (socket) => this.onConnection(socket as ArgusSocket));
    this.io = io;
    this.publisher.attach(io);
    this.presence.start();
  }

  onApplicationShutdown(): void {
    const io = this.io;
    if (!io) return;
    this.io = null;
    this.publisher.detach();
    // HTTP sunucusunu Nest kapatır; burada yalnızca bağlantılar ve Redis.
    io.disconnectSockets(true);
    io.engine.close();
    // `quit` Redis erişilemezken bekler; kapanışta bağlantı hemen bırakılır.
    for (const client of this.redisClients) client.disconnect();
  }

  /**
   * Tarayıcı bağlantısında Origin izinli listede olmalı (`CORS_ORIGINS`; boşsa geliştirme).
   * Origin'siz istemci (mobil uygulama) bilete güvenir.
   */
  private originAllowed(req: IncomingMessage): boolean {
    const origin = req.headers.origin;
    if (!origin || this.env.CORS_ORIGINS.length === 0) return true;
    return this.env.CORS_ORIGINS.includes(origin);
  }

  private async authenticate(socket: ArgusSocket): Promise<boolean> {
    const auth = await this.tickets.redeem((socket.handshake.auth as { ticket?: unknown }).ticket);
    if (!auth || (await this.revocations.isRevoked(auth.sessionId))) return false;
    socket.data.auth = auth;
    socket.data.watched = new Map();
    return true;
  }

  private onConnection(socket: ArgusSocket): void {
    const { auth } = socket.data;
    if (auth.actorId) {
      // Mağaza adına çalışan (ADR-0058): sahibin odasına değil, yalnızca satıcı tarafı sohbet
      // olaylarının gittiği odaya; sahibin çevrimiçi durumunu da değiştirmez.
      void socket.join([
        delegateRoom(auth.publicId),
        memberRoom(auth.publicId, auth.actorId),
        sessionRoom(auth.sessionId),
      ]);
    } else {
      void socket.join([userRoom(auth.publicId), sessionRoom(auth.sessionId)]);
      void this.presence.connected(auth.publicId);
    }
    socket.on(CLIENT_EVENTS.watch, (payload: unknown, ack?: unknown) => {
      void this.watch(socket, payload).then((result) => {
        if (typeof ack === 'function') (ack as (r: WatchAck) => void)(result);
      });
    });
    socket.on(CLIENT_EVENTS.unwatch, (payload: unknown) => {
      const parsed = conversationPayload.safeParse(payload);
      if (parsed.success) this.unwatch(socket, parsed.data.conversationId);
    });
    socket.on(CLIENT_EVENTS.typing, (payload: unknown) => this.typing(socket, payload));
    socket.on('disconnect', () => {
      if (!auth.actorId) void this.presence.disconnected(auth.publicId);
    });
  }

  /** Sohbeti izle: taraf olmalı. Engel varsa çevrimiçi ve yazıyor bilgisi paylaşılmaz. */
  async watch(socket: ArgusSocket, payload: unknown): Promise<WatchAck> {
    const parsed = conversationPayload.safeParse(payload);
    if (!parsed.success) return { ok: false, code: 'common.errors.validation' };
    const { conversationId } = parsed.data;
    const { auth, watched } = socket.data;
    try {
      const located = await this.conversations.locate(auth, conversationId);
      const me = partyOf(located.market, located.conversation, located.side);
      const them = partyOf(located.market, located.conversation, otherSide(located.side));
      const { byA, byB } = await this.blocks.between(me, them);
      const counterpart = encodeId(them.market, them.userId);
      const blocked = byA || byB;
      this.unwatch(socket, conversationId);
      if (watched.size >= MAX_WATCHED) this.unwatch(socket, watched.keys().next().value!);
      watched.set(conversationId, { counterpart, blocked, typingAt: 0 });
      if (blocked) return { ok: true, online: false, lastSeenAt: null };
      await socket.join(presenceRoom(counterpart));
      return { ok: true, ...(await this.presence.status(counterpart)) };
    } catch (error) {
      if (error instanceof AppException) return { ok: false, code: error.key };
      this.logger.warn(`Sohbet izlenemedi: ${String(error)}`);
      return { ok: false, code: 'common.errors.unavailable' };
    }
  }

  private unwatch(socket: ArgusSocket, conversationId: string): void {
    const { watched } = socket.data;
    const current = watched.get(conversationId);
    if (!current) return;
    watched.delete(conversationId);
    const stillWatched = [...watched.values()].some((w) => w.counterpart === current.counterpart);
    if (!stillWatched) void socket.leave(presenceRoom(current.counterpart));
  }

  /** "Yazıyor": yalnızca izlenen, engelsiz sohbette; sohbet başına 2 sn'de bir. */
  typing(socket: ArgusSocket, payload: unknown, now = Date.now()): void {
    const parsed = conversationPayload.safeParse(payload);
    if (!parsed.success) return;
    const { conversationId } = parsed.data;
    const watch = socket.data.watched.get(conversationId);
    if (!watch || watch.blocked || now - watch.typingAt < TYPING_INTERVAL_MS) return;
    watch.typingAt = now;
    this.publisher.toUser(watch.counterpart, SERVER_EVENTS.typing, { conversationId });
  }
}
