import { expect, test, type Page } from '@playwright/test';
import { messages, registerAndLogin, uniqueEmail, WEB } from './support';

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

for (const width of [390, 1440]) {
  test(`${width}px: dijital kategori koyu temayla, büyük başlık ve oyun afişleriyle açılır`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${WEB.TR}/tr/e-pin-ve-oyun`);
    await expect(page.getByTestId('digital-hero').getByTestId('category-title')).toBeVisible();
    await expect(page.locator('[data-world="games"][data-theme="dark"]')).toBeVisible();
    const posters = page.getByTestId('digital-games').getByRole('link');
    await expect(posters.first()).toBeInViewport();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await posters.first().click();
    await expect(page.getByTestId('game-hub')).toBeVisible();
  });
}

test('giriş ve kayıt sayfasında pano: geniş ekranda formun yanında, telefonda altında', async ({
  page,
}) => {
  for (const path of ['/tr/giris', '/tr/kayit']) {
    for (const [width, beside] of [
      [1440, true],
      [390, false],
    ] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${WEB.TR}${path}`);
      const panel = (await page.getByTestId('auth-benefits').boundingBox())!;
      const title = (await page.getByRole('heading', { level: 1 }).boundingBox())!;
      if (beside) expect(title.x).toBeGreaterThan(panel.x + panel.width);
      else expect(panel.y).toBeGreaterThan(title.y);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    }
  }
});

test('alt bilgide kategoriler ve dünyalar', async ({ page }) => {
  await page.goto(`${WEB.BG}/bg/vhod`);
  const footer = page.getByRole('contentinfo');
  await expect(footer.getByTestId('footer-categories').getByRole('link').first()).toBeVisible();
  const t = messages('bg');
  await footer.getByRole('link', { name: t('worlds.games.name'), exact: true }).click();
  await expect(page.getByTestId('world-title')).toBeVisible();
});

test('hesap özeti ve menüsü: telefonda kapalı menü, bölüm seçilince kapanır', async ({ page }) => {
  const t = messages('tr');
  await registerAndLogin(page, WEB.TR, 'tr', {
    email: uniqueEmail('gorsel'),
    password: 'E2e-Test-Parola-2026',
    displayName: 'Deniz',
  });
  await expect(page.getByTestId('account-overview')).toContainText(
    t('account.overview.hello').replace('{name}', 'Deniz'),
  );
  await expect(page.getByTestId('account-nav')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('account-nav')).toBeHidden();
  const menu = page.getByTestId('account-menu');
  await menu.locator('summary').click();
  await menu.getByRole('link', { name: t('account.nav.favorites'), exact: true }).click();
  await expect(page.getByTestId('no-favorites')).toBeVisible();
  await expect(menu.getByRole('navigation')).toBeHidden();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.goto(`${WEB.TR}/tr/mesajlar`);
  await expect(page.getByTestId('inbox-empty').getByRole('link')).toHaveCount(2);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});
