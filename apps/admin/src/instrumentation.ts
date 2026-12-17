/** Sunucu açılışı: market ayarı eşitlemesi (ADR-0064). */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startMarketSettingsSync } = await import('./server/market-settings');
    await startMarketSettingsSync();
  }
}
