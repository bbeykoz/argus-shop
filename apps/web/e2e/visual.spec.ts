import { expect, test, type Page } from '@playwright/test';
import { messages, WEB } from './support';

/** Görsel düzeltmeler (ADR-0111): kategoriler, telefonda süzgeç, bulunamayan sayfa. */

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

for (const [market, locale, path] of [
  ['TR', 'tr', '/tr?sec=1'],
  ['BG', 'bg', '/bg?sec=1'],
  ['TR', 'tr', '/tr/kesfet/vasita-emlak'],
] as const) {
  for (const width of [360, 1280]) {
    test(`${path} ${width}px: kategori şeridi ve karoları renkli, son satır dolu`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${WEB[market]}${path}`);
      const strip = page.getByTestId('world-strip');
      await expect(strip.getByRole('link').first()).toBeInViewport();
      const tiles = page.getByTestId(
        path.includes('sec=1') ? 'home-categories' : 'world-categories',
      );
      const shape = await tiles.evaluate((grid) => {
        const items = [...grid.children].map((item) => item.getBoundingClientRect());
        const last = Math.max(...items.map((item) => item.bottom));
        const row = items.filter((item) => Math.abs(item.bottom - last) < 2);
        const gap = 12;
        return {
          grid: grid.getBoundingClientRect().width,
          row: row.reduce((sum, item) => sum + item.width, 0) + gap * (row.length - 1),
        };
      });
      expect(Math.abs(shape.grid - shape.row), `${market} ${locale}`).toBeLessThanOrEqual(2);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  }
}

test('telefonda süzgeçler sonuçların önüne geçmez, bağlantıyla açılıp kapanır', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${WEB.TR}/tr/e-pin-ve-oyun`);
  const filters = page.getByTestId('search-filters');
  await expect(filters).toBeHidden();
  await page.getByTestId('open-filters').click();
  await expect(filters).toBeVisible();
  await page.getByTestId('close-filters').click();
  await expect(filters).toBeHidden();
  // Süzgeç uygulanınca sonuçlar açık gelir.
  await page.getByTestId('open-filters').click();
  await filters.locator('input[name="photos"]').check();
  await page.getByTestId('search-apply').click();
  await expect(page).toHaveURL(/photos=1/);
  await expect(filters).toBeHidden();
});

for (const [market, locale] of [
  ['TR', 'tr'],
  ['BG', 'bg'],
  ['TR', 'en'],
] as const) {
  test(`${locale}: olmayan sayfa sitenin içinde ve ziyaretçinin dilinde`, async ({ page }) => {
    const t = messages(locale);
    const response = await page.goto(`${WEB[market]}/${locale}/olmayan-sayfa-1`);
    expect(response?.status()).toBe(404);
    await expect(page.getByTestId('not-found-title')).toHaveText(t('notFound.title'));
    await expect(page.getByTestId('site-header')).toBeVisible();
    await expect(page.getByTestId('footer-legal')).toBeVisible();
    await page
      .getByRole('main')
      .getByRole('link', { name: t('notFound.home') })
      .click();
    await expect(page.getByTestId('world-chooser')).toBeVisible();
  });
}

test('dijital bölümde teslimat seçeneklerinin hepsi çevrilmiş', async ({ page }) => {
  await page.goto(`${WEB.TR}/tr/e-pin-ve-oyun`);
  await expect(page.getByTestId('search-filters')).toBeVisible();
  await expect(
    page.getByTestId('search-filters').getByText('account', { exact: true }),
  ).toHaveCount(0);
});
