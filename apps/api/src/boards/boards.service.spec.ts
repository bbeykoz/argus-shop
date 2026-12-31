import { applyMarketOverrides } from '@argus/config';
import { encodeId, type Market } from '@argus/types';
import type { AuthUser } from '../auth/auth.types.js';
import { IS_PUBLIC } from '../auth/decorators.js';
import type { RequestContext } from '../context/request-context.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import type { ListingsService } from '../listings/listings.service.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import { BoardsController, MyBoardsController } from './boards.controller.js';
import { boardCreateSchema, boardVoteSchema } from './boards.schemas.js';
import { BoardsService } from './boards.service.js';

const NOW = new Date('2026-12-31T09:00:00Z');
const OWNER = '0193a000-0000-7000-8000-0000000000aa';
const USER = { market: 'TR' as Market, userId: OWNER } as AuthUser;
const A = '0193a000-0000-7000-8000-000000000001';
const B = '0193a000-0000-7000-8000-000000000002';
const GONE = '0193a000-0000-7000-8000-000000000003';
const VOTER = '0193a000-0000-7000-8000-0000000000b1';
const TOKEN = 'abcdefghijklmnop';

interface Options {
  readonly board?: Record<string, unknown> | null;
  readonly found?: number;
  readonly open?: number;
  readonly voters?: number;
  readonly inBoard?: boolean;
}

function setup(options: Options = {}) {
  const secrets = new Map<string, { boardId: string; secretHash: string }>();
  const board = {
    id: 'b1',
    token: TOKEN,
    userId: OWNER,
    title: 'Yeni araba',
    expiresAt: new Date('2027-01-30T09:00:00Z'),
    user: { status: 'ACTIVE', profile: { displayName: 'Ali' } },
  };
  const db = {
    listing: { count: vi.fn(async () => options.found ?? 2) },
    choiceBoard: {
      count: vi.fn(async () => options.open ?? 0),
      create: vi.fn(async (_args: { data: Record<string, unknown> }) => ({})),
      findMany: vi.fn(async () => [
        {
          token: TOKEN,
          title: null,
          createdAt: NOW,
          expiresAt: board.expiresAt,
          _count: { items: 2, voters: 1 },
        },
      ]),
      deleteMany: vi.fn(async () => ({ count: 1 })),
      findUnique: vi.fn(async () =>
        options.board === null ? null : { ...board, ...options.board },
      ),
      findUniqueOrThrow: vi.fn(async () => ({
        items: [
          { listing: { id: A, status: 'ACTIVE' } },
          { listing: { id: GONE, status: 'PASSIVE' } },
          { listing: { id: B, status: 'SOLD' } },
        ],
        voters: [
          {
            id: VOTER,
            name: 'Ayşe',
            votes: [
              { listingId: A, choice: 'LOVE' },
              { listingId: GONE, choice: 'LOVE' },
            ],
          },
        ],
      })),
    },
    choiceBoardItem: {
      findUnique: vi.fn(async () => (options.inBoard === false ? null : { listingId: A })),
    },
    choiceBoardVoter: {
      count: vi.fn(async () => options.voters ?? 0),
      create: vi.fn(async ({ data }: { data: { boardId: string; secretHash: string } }) => {
        secrets.set(VOTER, data);
        return { id: VOTER };
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        return secrets.get(where.id) ?? null;
      }),
    },
    choiceBoardVote: {
      upsert: vi.fn(async () => ({})),
      deleteMany: vi.fn(async () => ({ count: 1 })),
    },
  };
  const listings = {
    cards: vi.fn(async (_m: Market, _l: string, rows: readonly { id: string }[]) =>
      rows.map(({ id }) => ({ id })),
    ),
  };
  const notifications = { notifySafely: vi.fn(async () => undefined) };
  const service = new BoardsService(
    { db: () => db } as unknown as DatabaseRouter,
    listings as unknown as ListingsService,
    notifications as unknown as NotificationsService,
  );
  return { service, db, listings, notifications };
}

const key = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: { key?: string }) => error.key ?? String(error),
  );
const vote = (extra: Record<string, unknown> = {}) =>
  boardVoteSchema.parse({ listingId: A, choice: 'LOVE', ...extra });

afterEach(() => applyMarketOverrides('TR', {}));

describe('birlikte seçelim: liste açma', () => {
  it('sırayı ve süreyi kaydeder, tahmin edilemez bir bağlantı verir', async () => {
    const { service, db } = setup();
    const { token } = await service.create(USER, { title: 'Yeni araba', listingIds: [A, B] }, NOW);
    expect(token).toMatch(/^[\w-]{16}$/);
    expect(db.choiceBoard.create.mock.calls[0]![0].data).toMatchObject({
      userId: OWNER,
      token,
      title: 'Yeni araba',
      expiresAt: new Date('2027-01-30T09:00:00Z'),
      items: {
        create: [
          { listingId: A, position: 0 },
          { listingId: B, position: 1 },
        ],
      },
    });
  });

  it('kapalı market, fazla ilan, yayında olmayan ilan, dolu hesap ve adda telefon reddedilir', async () => {
    const input = { title: null, listingIds: [A, B] };
    const many = Array.from({ length: 11 }, (_, i) => `id${i}`);
    expect(await key(setup().service.create(USER, { listingIds: many }, NOW))).toBe(
      'listing.errors.boardTooMany',
    );
    expect(await key(setup({ found: 1 }).service.create(USER, input, NOW))).toBe(
      'listing.errors.notFound',
    );
    expect(await key(setup({ open: 20 }).service.create(USER, input, NOW))).toBe(
      'listing.errors.boardLimit',
    );
    expect(
      await key(setup().service.create(USER, { ...input, title: 'Ara 0532 123 45 67' }, NOW)),
    ).toBe('listing.errors.boardContact');
    applyMarketOverrides('TR', {
      boards: { enabled: false, maxItems: 10, validDays: 30, maxPerUser: 20, maxVoters: 20 },
    });
    expect(await key(setup().service.create(USER, input, NOW))).toBe(
      'listing.errors.boardNotFound',
    );
  });

  it('kendi listeleri ve silme', async () => {
    const { service, db } = setup();
    expect((await service.mine(USER, NOW)).items).toEqual([
      expect.objectContaining({ token: TOKEN, items: 2, voters: 1 }),
    ]);
    await service.remove(USER, TOKEN);
    expect(db.choiceBoard.deleteMany).toHaveBeenCalledWith({
      where: { token: TOKEN, userId: OWNER },
    });
  });

  it('şema: en az iki farklı ilan', () => {
    expect(boardCreateSchema.safeParse({ listingIds: [A] }).success).toBe(false);
    expect(boardCreateSchema.safeParse({ listingIds: [A, A] }).success).toBe(false);
    expect(boardCreateSchema.parse({ title: '  ', listingIds: [A, B] }).title).toBeNull();
  });
});

describe('birlikte seçelim: görünüm', () => {
  it('yayından kalkan ilan ve oyları görünmez, öne çıkan yazılır', async () => {
    const { service } = setup();
    const view = await service.view('TR', 'tr', TOKEN, NOW);
    expect(view.items.map((item) => item.id)).toEqual([A, B]);
    expect(view.owner).toEqual({ id: encodeId('TR', OWNER), name: 'Ali' });
    expect(view.voters).toEqual([
      { id: VOTER, name: 'Ayşe', votes: [{ listingId: A, choice: 'LOVE' }] },
    ]);
    expect(view.leader).toBe(A);
  });

  it('süresi dolan, sahibi kapatılan ve bozuk bağlantı 404', async () => {
    const view = (options: Options, token = TOKEN) =>
      key(setup(options).service.view('TR', 'tr', token, NOW));
    expect(await view({ board: { expiresAt: NOW } })).toBe('listing.errors.boardNotFound');
    expect(await view({ board: { user: { status: 'BANNED', profile: null } } })).toBe(
      'listing.errors.boardNotFound',
    );
    expect(await view({ board: null })).toBe('listing.errors.boardNotFound');
    expect(await view({}, 'kısa')).toBe('listing.errors.boardNotFound');
    // Adı olmayan sahip yine listeyi açar.
    const { service } = setup({ board: { user: { status: 'RESTRICTED', profile: null } } });
    expect((await service.view('TR', 'tr', TOKEN, NOW)).owner.name).toBe('');
  });
});

describe('birlikte seçelim: oy', () => {
  it('ilk oy ad ister, listenin sahibine bir kez haber verir; sonrakiler anahtarla gelir', async () => {
    const { service, db, notifications } = setup();
    expect(await key(service.vote('TR', TOKEN, vote(), NOW))).toBe('listing.errors.boardName');
    expect(await key(service.vote('TR', TOKEN, vote({ name: 'ali@example.com' }), NOW))).toBe(
      'listing.errors.boardContact',
    );
    const { voter } = await service.vote('TR', TOKEN, vote({ name: 'Ayşe' }), NOW);
    expect(voter).toEqual({ id: VOTER, secret: expect.stringMatching(/^[\w-]{22}$/) });
    expect(db.choiceBoardVoter.create.mock.calls[0]![0].data.secretHash).not.toContain(
      voter.secret,
    );
    expect(notifications.notifySafely).toHaveBeenCalledWith(
      { market: 'TR', userId: OWNER },
      { type: 'boardVote', data: { board: TOKEN, boardTitle: 'Yeni araba', name: 'Ayşe' } },
    );
    await service.vote('TR', TOKEN, vote({ voter, choice: 'NO' }), NOW);
    expect(db.choiceBoardVoter.create).toHaveBeenCalledTimes(1);
    expect(db.choiceBoardVote.upsert).toHaveBeenLastCalledWith(
      expect.objectContaining({ update: { choice: 'NO' } }),
    );
    await service.vote('TR', TOKEN, vote({ voter, choice: null }), NOW);
    expect(db.choiceBoardVote.deleteMany).toHaveBeenCalledWith({
      where: { voterId: VOTER, listingId: A },
    });
    expect(notifications.notifySafely).toHaveBeenCalledTimes(1);
  });

  it('başkasının kimliği yanlış anahtarla kullanılamaz', async () => {
    const { service, db } = setup();
    const { voter } = await service.vote('TR', TOKEN, vote({ name: 'Ayşe' }), NOW);
    const forged = { id: voter.id, secret: 'x'.repeat(22) };
    expect(await key(service.vote('TR', TOKEN, vote({ voter: forged }), NOW))).toBe(
      'listing.errors.boardName',
    );
    expect(db.choiceBoardVote.upsert).toHaveBeenCalledTimes(1);
  });

  it('listede olmayan ilan ve dolu liste reddedilir; sahibinin oyu bildirim göndermez', async () => {
    const named = vote({ name: 'Ayşe' });
    expect(await key(setup({ inBoard: false }).service.vote('TR', TOKEN, named, NOW))).toBe(
      'listing.errors.boardNotFound',
    );
    expect(await key(setup({ voters: 20 }).service.vote('TR', TOKEN, named, NOW))).toBe(
      'listing.errors.boardFull',
    );
    const { service, notifications } = setup({ board: { title: null } });
    await service.vote('TR', TOKEN, vote({ name: 'Ali', own: true }), NOW);
    expect(notifications.notifySafely).not.toHaveBeenCalled();
  });
});

describe('birlikte seçelim: uçlar', () => {
  it('kendi listeleri giriş ister, bağlantı istemez', async () => {
    const s = {
      mine: vi.fn(async () => ({ items: [] })),
      create: vi.fn(async () => ({ token: TOKEN })),
      remove: vi.fn(async () => undefined),
      view: vi.fn(async () => ({})),
      vote: vi.fn(async () => ({})),
    };
    const mine = new MyBoardsController(s as unknown as BoardsService);
    await mine.list(USER);
    await mine.create(USER, { listingIds: [A, B] });
    await mine.remove(USER, TOKEN);
    expect(s.remove).toHaveBeenCalledWith(USER, TOKEN);
    expect(Reflect.getMetadata(IS_PUBLIC, MyBoardsController)).toBeUndefined();
    const open = new BoardsController(s as unknown as BoardsService);
    const ctx = { market: 'TR', locale: 'bg' } as RequestContext;
    await open.view(ctx, TOKEN);
    await open.vote(ctx, TOKEN, vote());
    expect(s.view).toHaveBeenCalledWith('TR', 'bg', TOKEN);
    expect(s.vote).toHaveBeenCalledWith('TR', TOKEN, vote());
    expect(Reflect.getMetadata(IS_PUBLIC, BoardsController)).toBe(true);
  });
});
