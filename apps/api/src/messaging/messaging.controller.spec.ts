import type { AuthUser } from '../auth/auth.types.js';
import type { RequestContext } from '../context/request-context.js';
import type { BlocksService } from './blocks.service.js';
import type { ConversationsService } from './conversations.service.js';
import type { MessagePhotosService } from './message-photos.service.js';
import type { MessageReportsService } from './message-reports.service.js';
import {
  BlocksController,
  ConversationsController,
  OffersController,
} from './messaging.controller.js';
import type { OffersService } from './offers.service.js';

const user = { userId: 'u', market: 'BG' } as AuthUser;
const ctx = { market: 'TR', locale: 'bg' } as RequestContext;
const mock = <T>(names: string[]) =>
  Object.fromEntries(names.map((n) => [n, vi.fn(async () => n)])) as unknown as T &
    Record<string, ReturnType<typeof vi.fn>>;

describe('messaging controllers', () => {
  it('sohbet uçları servise bağlam ve kimlikle gider', async () => {
    const conversations = mock<ConversationsService>([
      'inbox',
      'unread',
      'start',
      'detail',
      'messages',
      'send',
      'read',
    ]);
    const offers = mock<OffersService>([
      'make',
      'makeSwap',
      'accept',
      'reject',
      'withdraw',
      'checkout',
    ]);
    const reports = mock<MessageReportsService>(['report']);
    const photos = mock<MessagePhotosService>(['createUpload', 'send']);
    const c = new ConversationsController(conversations, offers, reports, photos);
    await c.photoUpload(user, 'tr_c', { contentType: 'image/png', size: 10 });
    expect(photos.createUpload).toHaveBeenCalledWith(user, 'tr_c', 'image/png', 10);
    await c.photo(user, 'tr_c', { key: 'k' });
    expect(photos.send).toHaveBeenCalledWith(user, 'tr_c', 'k');
    await c.inbox(user, ctx, 'cur');
    expect(conversations.inbox).toHaveBeenCalledWith(user, 'bg', 'cur');
    await c.inbox(user, ctx, ['x']);
    expect(conversations.inbox).toHaveBeenLastCalledWith(user, 'bg', undefined);
    await c.unread(user);
    await c.start(user, ctx, { listingId: 'l', text: 't' });
    expect(conversations.start).toHaveBeenCalledWith(user, 'TR', { listingId: 'l', text: 't' });
    await c.detail(user, ctx, 'tr_c');
    await c.messages(user, 'tr_c', 'tr_m');
    expect(conversations.messages).toHaveBeenCalledWith(user, 'tr_c', 'tr_m');
    await c.send(user, 'tr_c', { text: 't' });
    await expect(c.read(user, 'tr_c')).resolves.toBeUndefined();
    await c.offer(user, 'tr_c', { amountMinor: 5 });
    expect(offers.make).toHaveBeenCalledWith(user, 'tr_c', 5);
    const swap = { listingId: 'l2', amountMinor: 0, payer: null };
    await c.swapOffer(user, 'tr_c', swap);
    expect(offers.makeSwap).toHaveBeenCalledWith(user, 'tr_c', swap);
    await expect(c.report(user, 'tr_c', { reason: 'SPAM' })).resolves.toBeUndefined();

    const o = new OffersController(offers);
    await o.accept(user, 'tr_o');
    await o.reject(user, 'tr_o');
    await o.withdraw(user, 'tr_o');
    await o.checkout(user, ctx, 'tr_o');
    expect(offers.checkout).toHaveBeenCalledWith(user, 'bg', 'tr_o');
  });

  it('engelleme uçları', async () => {
    const blocks = mock<BlocksService>(['list', 'block', 'unblock']);
    const b = new BlocksController(blocks);
    await b.list(user);
    await expect(b.block(user, { userId: 'tr_x' })).resolves.toBeUndefined();
    await expect(b.unblock(user, 'tr_x')).resolves.toBeUndefined();
    expect(blocks.unblock).toHaveBeenCalledWith(user, 'tr_x');
  });
});
