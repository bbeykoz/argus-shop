import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { getMarketConfig } from '@argus/config';
import { encodeId, type Locale, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { PUBLIC_STATUSES } from '../listings/listing-rules.js';
import { ListingsService } from '../listings/listings.service.js';
import { findContacts } from '../moderation/contact.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { boardLeader } from './boards-rules.js';
import { BOARD_TOKEN, type BoardCreateInput, type BoardVoteInput } from './boards.schemas.js';

const DAY_MS = 86_400_000;

const notFound = () => new AppException('listing.errors.boardNotFound', HttpStatus.NOT_FOUND);
/** Bağlantıyı açan herkesin gördüğü yazı: telefon, IBAN, bağlantı taşıyamaz. */
function plainText(text: string | null | undefined): void {
  if (text && findContacts(text).length > 0) {
    throw new AppException('listing.errors.boardContact', HttpStatus.BAD_REQUEST);
  }
}
const hash = (secret: string) => createHash('sha256').update(secret).digest('hex');
const matches = (secret: string, stored: string) =>
  timingSafeEqual(Buffer.from(hash(secret)), Buffer.from(stored));

/**
 * Birlikte seçelim (ADR-0143): kişi birkaç ilanı tek bağlantıda toplar, eşi ya da arkadaşı üye
 * olmadan oy verir. Bağlantıyı bilen açar; süresi dolunca kapanır ve silinir.
 */
@Injectable()
export class BoardsService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly listings: ListingsService,
    private readonly notifications: NotificationsService,
  ) {}

  async create(auth: AuthUser, input: BoardCreateInput, now = new Date()) {
    const { market, userId } = auth;
    const { boards } = this.config(market);
    plainText(input.title);
    if (input.listingIds.length > boards.maxItems) {
      throw new AppException('listing.errors.boardTooMany', HttpStatus.CONFLICT, {
        values: { max: boards.maxItems },
      });
    }
    const db = this.databases.db(market);
    const [open, found] = await Promise.all([
      db.choiceBoard.count({ where: { userId, expiresAt: { gt: now } } }),
      db.listing.count({
        where: { id: { in: [...input.listingIds] }, status: { in: [...PUBLIC_STATUSES] } },
      }),
    ]);
    if (found !== input.listingIds.length) {
      throw new AppException('listing.errors.notFound', HttpStatus.NOT_FOUND);
    }
    if (open >= boards.maxPerUser) {
      throw new AppException('listing.errors.boardLimit', HttpStatus.CONFLICT, {
        values: { max: boards.maxPerUser },
      });
    }
    const token = randomBytes(12).toString('base64url');
    await db.choiceBoard.create({
      data: {
        userId,
        token,
        title: input.title ?? null,
        expiresAt: new Date(now.getTime() + boards.validDays * DAY_MS),
        items: { create: input.listingIds.map((listingId, position) => ({ listingId, position })) },
      },
    });
    return { token };
  }

  /** Kullanıcının süren listeleri, yenisi önce. */
  async mine(auth: AuthUser, now = new Date()) {
    const rows = await this.databases.db(auth.market).choiceBoard.findMany({
      where: { userId: auth.userId, expiresAt: { gt: now } },
      orderBy: { createdAt: 'desc' },
      select: {
        token: true,
        title: true,
        createdAt: true,
        expiresAt: true,
        _count: { select: { items: true, voters: true } },
      },
    });
    return {
      items: rows.map(({ _count, ...row }) => ({
        ...row,
        createdAt: row.createdAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
        items: _count.items,
        voters: _count.voters,
      })),
    };
  }

  async remove(auth: AuthUser, token: string): Promise<void> {
    await this.databases
      .db(auth.market)
      .choiceBoard.deleteMany({ where: { token, userId: auth.userId } });
  }

  /** Bağlantıyı açanın gördüğü liste. Yayından kaldırılan ilan görünmez, satılan işaretlenir. */
  async view(market: Market, locale: Locale, token: string, now = new Date()) {
    const board = await this.open(market, token, now);
    const rows = await this.databases.db(market).choiceBoard.findUniqueOrThrow({
      where: { id: board.id },
      select: {
        items: { orderBy: { position: 'asc' }, select: { listing: true } },
        voters: {
          orderBy: { createdAt: 'asc' },
          select: { id: true, name: true, votes: { select: { listingId: true, choice: true } } },
        },
      },
    });
    const shown = rows.items
      .map((item) => item.listing)
      .filter((listing) => PUBLIC_STATUSES.includes(listing.status));
    const items = await this.listings.cards(market, locale, shown);
    const visible = new Set(items.map((item) => item.id));
    const voters = rows.voters.map((voter) => ({
      ...voter,
      votes: voter.votes.filter((vote) => visible.has(vote.listingId)),
    }));
    return {
      token,
      title: board.title,
      owner: { id: encodeId(market, board.userId), name: board.user.profile?.displayName ?? '' },
      expiresAt: board.expiresAt.toISOString(),
      items,
      voters,
      leader: boardLeader(voters.flatMap((voter) => voter.votes)),
    };
  }

  /**
   * Oy verir, değiştirir ya da geri alır. İlk oyda ad istenir ve oy verene gizli bir anahtar döner;
   * sonraki oylar o anahtarla gelir. Anahtarın yalnızca özeti saklanır.
   */
  async vote(market: Market, token: string, input: BoardVoteInput, now = new Date()) {
    const board = await this.open(market, token, now);
    const db = this.databases.db(market);
    const item = await db.choiceBoardItem.findUnique({
      where: { boardId_listingId: { boardId: board.id, listingId: input.listingId } },
      select: { listingId: true },
    });
    if (!item) throw notFound();
    const known = input.voter ? await this.voter(market, board.id, input.voter) : null;
    const voter = known ?? (await this.join(market, board, input));
    const key = { voterId: voter.id, listingId: input.listingId };
    if (input.choice === null) {
      await db.choiceBoardVote.deleteMany({ where: key });
    } else {
      await db.choiceBoardVote.upsert({
        where: { voterId_listingId: key },
        create: { ...key, choice: input.choice },
        update: { choice: input.choice },
      });
    }
    return { voter: { id: voter.id, secret: voter.secret } };
  }

  private async voter(
    market: Market,
    boardId: string,
    { id, secret }: NonNullable<BoardVoteInput['voter']>,
  ) {
    const row = await this.databases
      .db(market)
      .choiceBoardVoter.findUnique({ where: { id }, select: { boardId: true, secretHash: true } });
    return row?.boardId === boardId && matches(secret, row.secretHash) ? { id, secret } : null;
  }

  private async join(
    market: Market,
    board: Awaited<ReturnType<BoardsService['open']>>,
    { name, own }: BoardVoteInput,
  ) {
    if (!name) throw new AppException('listing.errors.boardName', HttpStatus.BAD_REQUEST);
    plainText(name);
    const { maxVoters } = this.config(market).boards;
    const db = this.databases.db(market);
    if ((await db.choiceBoardVoter.count({ where: { boardId: board.id } })) >= maxVoters) {
      throw new AppException('listing.errors.boardFull', HttpStatus.CONFLICT, {
        values: { max: maxVoters },
      });
    }
    const secret = randomBytes(16).toString('base64url');
    const { id } = await db.choiceBoardVoter.create({
      data: { boardId: board.id, name, secretHash: hash(secret) },
      select: { id: true },
    });
    if (!own) {
      await this.notifications.notifySafely(
        { market, userId: board.userId },
        { type: 'boardVote', data: { board: board.token, boardTitle: board.title ?? '', name } },
      );
    }
    return { id, secret };
  }

  private async open(market: Market, token: string, now: Date) {
    this.config(market);
    const board = BOARD_TOKEN.test(token)
      ? await this.databases.db(market).choiceBoard.findUnique({
          where: { token },
          select: {
            id: true,
            token: true,
            userId: true,
            title: true,
            expiresAt: true,
            user: { select: { status: true, profile: { select: { displayName: true } } } },
          },
        })
      : null;
    const active = board?.user.status === 'ACTIVE' || board?.user.status === 'RESTRICTED';
    if (!board || !active || board.expiresAt <= now) throw notFound();
    return board;
  }

  private config(market: Market) {
    const config = getMarketConfig(market);
    if (!config.boards.enabled) throw notFound();
    return config;
  }
}
