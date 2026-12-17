import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyMarketOverrides, getMarketConfig, marketDefaults } from './markets.js';
import { createMarketSettingsSync } from './sync.js';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => {
  applyMarketOverrides('TR', {});
  applyMarketOverrides('BG', {});
  vi.useRealTimers();
});

describe('market ayarı eşitlemesi', () => {
  it('iki marketin farklarını uygular', async () => {
    const fetch = vi.fn(async (url: string | URL | Request) =>
      String(url).includes('/tr/')
        ? json({ overrides: { reviews: { minCount: 9 } }, updatedAt: '2026-12-18T10:00:00.000Z' })
        : json({ overrides: {}, updatedAt: null }),
    );
    const sync = createMarketSettingsSync({ apiUrl: 'http://api', intervalMs: 60_000, fetch });
    await sync.refresh();
    expect(fetch).toHaveBeenCalledWith('http://api/v1/markets/tr/settings', expect.anything());
    expect(getMarketConfig('TR').reviews.minCount).toBe(9);
    expect(getMarketConfig('BG').reviews.minCount).toBe(marketDefaults('BG').reviews.minCount);
  });

  it('hata, geçersiz gövde ya da geçersiz farkta geçerli kayıt korunur', async () => {
    applyMarketOverrides('TR', { reviews: { minCount: 4 } });
    const onError = vi.fn();
    const responses = [
      json({}, 503),
      json({ nope: true }),
      json({ overrides: { currency: 'EUR' }, updatedAt: null }),
    ];
    const fetch = vi.fn(async () => responses.shift() ?? json({}, 500));
    const sync = createMarketSettingsSync({
      apiUrl: 'http://api',
      intervalMs: 60_000,
      fetch,
      onError,
    });
    for (let i = 0; i < 2; i += 1) await sync.refresh();
    expect(getMarketConfig('TR').reviews.minCount).toBe(4);
    expect(onError).toHaveBeenCalledTimes(4);
  });

  it('ilk yüklemeyi süre sınırıyla bekler, aralıkla yeniler, durunca bırakır', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(() => new Promise<Response>(() => undefined));
    const sync = createMarketSettingsSync({
      apiUrl: 'http://api',
      intervalMs: 60_000,
      firstLoadTimeoutMs: 1_000,
      fetch,
    });
    const started = sync.start();
    await vi.advanceTimersByTimeAsync(1_000);
    await started;
    await sync.start();
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetch).toHaveBeenCalledTimes(4);
    sync.stop();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(fetch).toHaveBeenCalledTimes(4);
  });
});
