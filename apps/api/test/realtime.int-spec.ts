import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { REALTIME_PATH } from '@argus/types';
import { io as connect, type Socket } from 'socket.io-client';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { signedUp, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 4c: gerçek zamanlı kanal gerçek Redis ve PostgreSQL üzerinde (ADR-0026): bilet, ileti
 * gecikmesi (< 1 sn kabul kriteri), okundu, yazıyor, çevrimiçi durumu, oturum iptali.
 */
const TR = 'tr.localhost';
const BG = 'bg.localhost';
const SHOES = stableId('category:fashion.shoes.women.sneakers');

let h: Harness;
let baseUrl: string;
const sockets: Socket[] = [];
const http = () => request(h.app.getHttpServer());
const bearer = (session: Session) => ({ Authorization: `Bearer ${session.accessToken}` });
const uuid = (session: Session) => session.user.id.replace(/^[a-z]{2}_/, '');
const marketOf = (session: Session) => session.user.id.slice(0, 2).toUpperCase() as 'TR' | 'BG';

beforeAll(async () => {
  h = await createHarness();
  for (const market of ['TR', 'BG'] as const) await h.app.get(CatalogSeeder).seed(market);
  await h.app.listen(0, '127.0.0.1');
  const { port } = h.app.getHttpServer().address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}`;
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});
afterEach(() => {
  for (const socket of sockets.splice(0)) socket.disconnect();
});

async function member(host: string, email: string): Promise<Session> {
  const session = await signedUp(h, host, email);
  await h.databases
    .db(marketOf(session))
    .user.update({ where: { id: uuid(session) }, data: { kycLevel: 1 } });
  return session;
}

async function listing(seller: Session) {
  const row = await h.databases.db('TR').listing.create({
    data: {
      id: randomUUID(),
      sellerId: uuid(seller),
      categoryId: SHOES,
      status: 'ACTIVE',
      title: 'Siyah deri bot',
      description: 'Bir kez giyildi, kutusuyla birlikte gönderilir.',
      originalLocale: 'tr',
      priceMinor: 250_000n,
      currency: 'TRY',
      publishedAt: new Date(),
    },
  });
  return row.id;
}

async function ticket(session: Session, host = TR): Promise<string> {
  const res = await http().post('/v1/realtime/tickets').set('Host', host).set(bearer(session));
  expect(res.body).not.toHaveProperty('code');
  expect(res.status).toBe(201);
  expect(res.body).toMatchObject({ expiresIn: 60, path: REALTIME_PATH });
  return res.body.ticket as string;
}

function open(ticketValue: string): Promise<Socket> {
  const socket = connect(baseUrl, {
    path: REALTIME_PATH,
    transports: ['websocket'],
    auth: { ticket: ticketValue },
    reconnection: false,
  });
  sockets.push(socket);
  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

function next<T>(socket: Socket, event: string, timeoutMs = 2_000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} gelmedi`)), timeoutMs);
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

describe('gerçek zamanlı mesajlaşma', () => {
  it('bilet tek kullanımlık; geçersiz biletle bağlanılamaz', async () => {
    const user = await member(TR, 'alici@example.com');
    const value = await ticket(user);
    await open(value);
    await expect(open(value)).rejects.toThrow('unauthorized');
    await expect(open('x'.repeat(43))).rejects.toThrow('unauthorized');
    await http().post('/v1/realtime/tickets').set('Host', TR).expect(401);
  });

  it('ileti < 1 sn; okundu, yazıyor ve çevrimiçi durumu', async () => {
    const seller = await member(TR, 'satici@example.com');
    const buyer = await member(BG, 'kupuvach@example.com');
    const listingId = await listing(seller);
    const { id: conversationId } = (
      await http()
        .post('/v1/conversations')
        .set('Host', TR)
        .set(bearer(buyer))
        .send({ listingId, text: 'Здравейте' })
        .expect(201)
    ).body as { id: string };

    const sellerSocket = await open(await ticket(seller));
    const buyerSocket = await open(await ticket(buyer, BG));

    // Satıcı sohbeti izler: alıcı bağlı, çevrimiçi.
    const ack = await sellerSocket.emitWithAck('conversation:watch', { conversationId });
    expect(ack).toEqual({ ok: true, online: true, lastSeenAt: null });
    expect(await buyerSocket.emitWithAck('conversation:watch', { conversationId })).toMatchObject({
      ok: true,
      online: true,
    });
    const stranger = await open(await ticket(await member(TR, 'yabanci@example.com')));
    expect(await stranger.emitWithAck('conversation:watch', { conversationId })).toEqual({
      ok: false,
      code: 'messaging.errors.conversationNotFound',
    });

    // Gecikme: REST isteğinin başlangıcından karşı tarafa ulaşana kadar.
    const latencies: number[] = [];
    for (let n = 0; n < 20; n += 1) {
      const received = next<{ conversationId: string; message: { body: string; fromMe: boolean } }>(
        sellerSocket,
        'message:new',
      );
      const echoed = next<{ message: { fromMe: boolean } }>(buyerSocket, 'message:new');
      const started = performance.now();
      await http()
        .post(`/v1/conversations/${conversationId}/messages`)
        .set('Host', BG)
        .set(bearer(buyer))
        .send({ text: `Съобщение ${n}` })
        .expect(201);
      const event = await received;
      latencies.push(performance.now() - started);
      expect(event).toMatchObject({
        conversationId,
        message: { body: `Съобщение ${n}`, fromMe: false },
      });
      expect((await echoed).message.fromMe).toBe(true);
    }
    latencies.sort((a, b) => a - b);
    const p95 = latencies[Math.ceil(latencies.length * 0.95) - 1]!;
    process.stdout.write(
      `realtime gecikme: medyan ${latencies[10]!.toFixed(1)} ms, p95 ${p95.toFixed(1)} ms\n`,
    );
    expect(p95).toBeLessThan(1_000);

    // Yazıyor: izlenen sohbette karşı tarafa.
    const typing = next<{ conversationId: string }>(sellerSocket, 'typing');
    buyerSocket.emit('typing', { conversationId });
    expect(await typing).toEqual({ conversationId });

    // Okundu: satıcı okudu, alıcıya "them".
    const read = next<{ by: string; conversationId: string }>(buyerSocket, 'conversation:read');
    await http()
      .post(`/v1/conversations/${conversationId}/read`)
      .set('Host', TR)
      .set(bearer(seller))
      .expect(204);
    expect(await read).toMatchObject({ conversationId, by: 'them' });

    // Teklif kartı da kanaldan gelir: pazarlar arası sohbette teklif yok, aynı markette var.
    const trBuyer = await member(TR, 'alici@example.com');
    const trBuyerSocket = await open(await ticket(trBuyer));
    const sameMarket = (
      await http()
        .post('/v1/conversations')
        .set('Host', TR)
        .set(bearer(trBuyer))
        .send({ listingId, text: 'Merhaba' })
        .expect(201)
    ).body.id as string;
    const offerEvent = next<{ message: { kind: string; offer: { amountMinor: string } } }>(
      sellerSocket,
      'message:new',
    );
    await http()
      .post(`/v1/conversations/${sameMarket}/offers`)
      .set('Host', TR)
      .set(bearer(trBuyer))
      .send({ amountMinor: 200_000 })
      .expect(201);
    expect((await offerEvent).message.kind).toBe('OFFER');
    trBuyerSocket.disconnect();

    // Çevrimdışı: alıcının tek bağlantısı kapanınca izleyen satıcıya son görülme gelir.
    const presence = next<{ userId: string; online: boolean; lastSeenAt: string }>(
      sellerSocket,
      'presence',
    );
    buyerSocket.disconnect();
    const offline = await presence;
    expect(offline).toMatchObject({ userId: buyer.user.id, online: false });
    expect(Date.parse(offline.lastSeenAt)).not.toBeNaN();
  });

  it('çıkış yapan oturumun bağlantısı kesilir', async () => {
    const user = await member(TR, 'alici@example.com');
    const socket = await open(await ticket(user));
    const closed = next<string>(socket, 'disconnect');
    await http().post('/v1/auth/logout').set('Host', TR).set(bearer(user)).expect(204);
    expect(await closed).toBe('io server disconnect');
  });
});
