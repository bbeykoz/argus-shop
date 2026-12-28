import { describe, expect, it, vi } from 'vitest';
import {
  AnalyticsAdminController,
  AnalyticsController,
  listingViewSchema,
  SellerSummaryController,
} from './analytics.controller.js';

const LISTING = '0193a000-0000-7000-8000-000000000001';
const ctx = { market: 'TR', locale: 'bg' } as never;

describe('analitik uçları', () => {
  it('görüntüleme bildirimi bulunulan marketin ilanını sayar', async () => {
    const recordView = vi.fn(async () => true);
    const controller = new AnalyticsController({ recordView } as never);
    await expect(controller.listingView(ctx, { listingId: LISTING })).resolves.toEqual({
      counted: true,
    });
    expect(recordView).toHaveBeenCalledWith('TR', LISTING);
    expect(listingViewSchema.safeParse({ listingId: 'abc' }).success).toBe(false);
    expect(listingViewSchema.safeParse({ listingId: LISTING, extra: 1 }).success).toBe(false);
  });

  it('satıcı özeti oturumdaki kullanıcı ve seçilen dönemle istenir', async () => {
    const summary = vi.fn(async () => ({ enabled: false }));
    const controller = new SellerSummaryController({ summary } as never);
    const user = { market: 'BG', userId: 'u1' } as never;
    await controller.summary(user, '90');
    expect(summary).toHaveBeenCalledWith(user, '90');
  });

  it('pano yol marketini ve isteğin dilini kullanır', async () => {
    const overview = vi.fn(async () => ({ enabled: false }));
    const controller = new AnalyticsAdminController({ overview } as never);
    await controller.overview('bg', ctx, '2026-12-01', '2026-12-07', 'x');
    expect(overview).toHaveBeenCalledWith('BG', 'bg', {
      from: '2026-12-01',
      to: '2026-12-07',
      category: 'x',
    });
  });
});
