import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, forwardHeaders } from './api';
import { cachedPublic, clearPublicCache } from './public-cache';

vi.mock('./api', () => ({ api: vi.fn(), forwardHeaders: vi.fn() }));

const headers = (market: string, locale: string) => ({
  'X-Argus-Market': market,
  'X-Argus-Locale': locale,
  'X-Forwarded-For': '203.0.113.9',
});

describe('cachedPublic', () => {
  beforeEach(() => {
    clearPublicCache();
    vi.useFakeTimers();
    vi.mocked(api).mockReset();
    vi.mocked(forwardHeaders).mockResolvedValue(headers('TR', 'tr'));
  });

  afterEach(() => vi.useRealTimers());

  it('süre dolana kadar market ve dil başına bir kez sorar', async () => {
    vi.mocked(api).mockResolvedValue({ ok: true, status: 200, data: ['a'] });
    expect(await cachedPublic('/v1/categories', 300)).toEqual({
      ok: true,
      status: 200,
      data: ['a'],
    });
    await cachedPublic('/v1/categories', 300);
    expect(api).toHaveBeenCalledTimes(1);
    expect(api).toHaveBeenCalledWith('/v1/categories', { auth: false });

    vi.mocked(forwardHeaders).mockResolvedValue(headers('TR', 'en'));
    await cachedPublic('/v1/categories', 300);
    vi.mocked(forwardHeaders).mockResolvedValue(headers('BG', 'tr'));
    await cachedPublic('/v1/categories', 300);
    expect(api).toHaveBeenCalledTimes(3);

    vi.mocked(forwardHeaders).mockResolvedValue(headers('TR', 'tr'));
    vi.advanceTimersByTime(301_000);
    await cachedPublic('/v1/categories', 300);
    expect(api).toHaveBeenCalledTimes(4);
  });

  it('hata önbelleğe alınmaz', async () => {
    const failure = {
      ok: false as const,
      error: { status: 503, code: 'common.errors.unavailable', message: '' },
    };
    vi.mocked(api).mockResolvedValueOnce(failure);
    vi.mocked(api).mockResolvedValueOnce({ ok: true, status: 200, data: [] });
    expect(await cachedPublic('/v1/places', 3600)).toEqual(failure);
    expect((await cachedPublic('/v1/places', 3600)).ok).toBe(true);
    expect(api).toHaveBeenCalledTimes(2);
  });
});
