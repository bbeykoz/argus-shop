import { authFor, meta } from '../../test/kyc-helpers.js';
import {
  ListingVideosModerationController,
  MyListingVideoController,
} from './listing-videos.controller.js';

const ME = authFor('TR');

function setup() {
  const service = {
    view: vi.fn(async () => ({ video: null })),
    createUpload: vi.fn(async () => ({ key: 'k' })),
    register: vi.fn(async () => ({ video: null })),
    remove: vi.fn(async () => undefined),
    reviewQueue: vi.fn(async () => ({ items: [], hasMore: false })),
    approve: vi.fn(async () => undefined),
    reject: vi.fn(async () => undefined),
  };
  return {
    service,
    mine: new MyListingVideoController(service as never),
    admin: new ListingVideosModerationController(service as never),
  };
}

it('satıcı uçları kullanıcıyı ve ilanı aktarır', async () => {
  const { service, mine } = setup();
  await mine.view(ME, 'l1');
  await mine.upload(ME, 'l1', { contentType: 'video/mp4', size: 5 });
  await mine.register(ME, 'l1', { key: 'k' });
  await mine.remove(ME, 'l1');
  expect(service.view).toHaveBeenCalledWith(ME, 'l1');
  expect(service.createUpload).toHaveBeenCalledWith(ME, 'l1', 'video/mp4', 5);
  expect(service.register).toHaveBeenCalledWith(ME, 'l1', 'k');
  expect(service.remove).toHaveBeenCalledWith(ME, 'l1');
});

it('moderatör uçları marketi yoldan alır; geçersiz sayfa ilk sayfadır', async () => {
  const { service, admin } = setup();
  for (const page of ['2', 'x', '-1', '5000', undefined]) await admin.queue('bg', page);
  expect(service.reviewQueue.mock.calls).toEqual([
    ['BG', 2],
    ['BG', 0],
    ['BG', 0],
    ['BG', 0],
    ['BG', 0],
  ]);
  await admin.approve('tr', 'v1', ME, meta);
  await admin.reject('tr', 'v1', { code: 'MISLEADING' }, ME, meta);
  expect(service.approve).toHaveBeenCalledWith('TR', 'v1', ME, meta);
  expect(service.reject).toHaveBeenCalledWith('TR', 'v1', { code: 'MISLEADING' }, ME, meta);
});
