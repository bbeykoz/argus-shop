import { expect, test } from '@playwright/test';
import { messages, WEB } from './support';

const WORLDS = ['classifieds', 'secondhand', 'stores', 'games'] as const;

test('TR: ilk ziyarette dünya seçimi, seçim hatırlanır, logo seçime döner', async ({ page }) => {
  const t = messages('tr');
  await page.goto(`${WEB.TR}/tr`);
  const chooser = page.getByTestId('world-chooser');
  await expect(chooser).toBeVisible();
  for (const id of WORLDS) {
    const panel = chooser.getByTestId(`world-panel-${id}`);
    await expect(panel).toBeVisible();
    await expect(panel.getByText(t(`worlds.${id}.name`), { exact: true })).toBeVisible();
    await expect(panel.getByTestId('world-count')).toHaveText(/\d/);
  }
  // Ana sayfa bölümleri: popüler kategoriler.
  // Sayfada tek arama kutusu vardır, başlıktaki.
  await expect(page.getByRole('search')).toHaveCount(1);
  await expect(page.getByTestId('home-topics')).toBeVisible();

  await chooser.getByTestId('world-panel-games').click();
  await expect(page).toHaveURL(/\/tr\/kesfet\/oyun$/);
  await expect(page.locator('[data-world="games"]')).toBeVisible();

  // Seçim çerezde: ana sayfa doğrudan seçilen dünyaya gider.
  await page.goto(`${WEB.TR}/tr`);
  await expect(page).toHaveURL(/\/tr\/kesfet\/oyun$/);

  // Logo seçim ekranına döner.
  await page.getByTestId('nav-logo').click();
  await expect(page).toHaveURL(/\/tr\?sec=1$/);
  await expect(page.getByTestId('world-chooser')).toBeVisible();
});

test('TR: bozuk dünya çerezi seçim ekranında bırakır', async ({ page, context }) => {
  await context.addCookies([{ name: 'argus_world', value: 'bozuk', url: WEB.TR }]);
  await page.goto(`${WEB.TR}/tr`);
  await expect(page).toHaveURL(/\/tr$/);
  await expect(page.getByTestId('world-chooser')).toBeVisible();
});

test('BG: dünya adları Bulgarca, mağaza paneli mağazalar sayfasına gider', async ({ page }) => {
  const t = messages('bg');
  await page.goto(`${WEB.BG}/bg`);
  const panel = page.getByTestId('world-panel-stores');
  await expect(panel.getByText(t('worlds.stores.name'), { exact: true })).toBeVisible();
  await panel.click();
  await expect(page).toHaveURL(/\/bg\/razgledai\/magazini$/);
});

test('dil değiştirilince dünya sayfası o dilin adresine yönlendirir', async ({ page }) => {
  await page.goto(`${WEB.TR}/en/explore/oyun`);
  await expect(page).toHaveURL(/\/en\/explore\/games$/);
  await expect(page.locator('[data-world="games"]')).toBeVisible();
});

for (const [market, locale, width] of [
  ['BG', 'bg', 360],
  ['TR', 'tr', 768],
  ['BG', 'bg', 768],
] as const) {
  test(`${market} ${width}px: dünya adları panelden taşmaz`, async ({ page }) => {
    const t = messages(locale);
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${WEB[market]}/${locale}`);
    for (const id of WORLDS) {
      const name = page
        .getByTestId(`world-panel-${id}`)
        .getByText(t(`worlds.${id}.name`), { exact: true });
      const overflow = await name.evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(overflow, `${id} adı ${overflow}px taşıyor`).toBeLessThanOrEqual(0);
    }
  });
}
