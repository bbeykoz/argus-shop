import { defineConfig, devices } from '@playwright/test';

/**
 * Uçtan uca testler çalışan compose yığınına karşı koşar (`docker compose up --build`).
 * Market alan adından seçilir: tr.localhost → TR, bg.localhost → BG. E-posta ve geliştirme
 * SMS'leri Mailpit'ten okunur.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    // Çerez tercihi verilmiş sayılır (reklam çerezleri reddedildi): alttaki onay bandı diğer
    // testlerin düğmelerini örtmesin. Bandın kendi testi boş durumla başlar (`ads.spec`).
    storageState: './e2e/consent-rejected.json',
    // Arka plan baloncukları duruk (ADR-0094): GPU'suz CI tarayıcısında sürekli canlandırma
    // işlemciyi API ve veritabanıyla paylaşıp testleri ~5 kat yavaşlatıyordu.
    contextOptions: { reducedMotion: 'reduce' },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      testIgnore: /legal-reconsent\.spec\.ts$/,
    },
    // Yeniden onaylı sözleşme yayımı o ana kadar kayıt olan herkesi bekletir (ADR-0066): diğer
    // testlerin kullanıcılarını etkilemesin diye en sonda koşar. Tek başına: `--no-deps`.
    {
      name: 'reconsent',
      use: { ...devices['Desktop Chrome'] },
      testMatch: /legal-reconsent\.spec\.ts$/,
      dependencies: ['chromium'],
    },
  ],
});
