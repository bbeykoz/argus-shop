import { expect, test, type Page } from '@playwright/test';
import { messages, PASSWORD, registerAndLogin, uniqueEmail, WEB } from './support';

/** Birinci satırdaki öğeler: logo, sepet ve menü aynı yükseklikte durur. */
async function firstRow(page: Page, extra: readonly string[] = []) {
  const centers: number[] = [];
  for (const id of ['nav-logo', 'nav-cart', 'menu-open', ...extra]) {
    const box = (await page.getByTestId(id).boundingBox())!;
    centers.push(box.y + box.height / 2);
    expect(box.x, `${id} soldan taşıyor`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `${id} sağdan taşıyor`).toBeLessThanOrEqual(
      page.viewportSize()!.width,
    );
  }
  expect(Math.max(...centers) - Math.min(...centers)).toBeLessThan(8);
  const search = (await page.getByTestId('header-search').boundingBox())!;
  expect(search.y).toBeGreaterThan(Math.max(...centers));
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, `sayfa ${overflow}px taşıyor`).toBeLessThanOrEqual(0);
}

for (const [market, locale] of [
  ['TR', 'tr'],
  ['BG', 'bg'],
] as const) {
  for (const width of [320, 360, 390]) {
    test(`${market} ${width}px: başlık tek satır ve altında arama`, async ({ page }) => {
      await page.setViewportSize({ width, height: 740 });
      await page.goto(`${WEB[market]}/${locale}`);
      await firstRow(page);
    });
  }
}

test('BG 320px, girişli: bildirim de aynı satırda; menüde hesap ve çıkış', async ({ page }) => {
  const t = messages('bg');
  await registerAndLogin(page, WEB.BG, 'bg', {
    email: uniqueEmail('menu'),
    password: PASSWORD,
    displayName: 'Меню Тест',
  });
  await page.setViewportSize({ width: 320, height: 740 });
  await firstRow(page, ['nav-notifications']);
  await page.getByTestId('menu-open').click();
  const menu = page.getByTestId('menu-panel');
  await expect(menu.getByTestId('menu-account')).toBeVisible();
  await menu.getByTestId('menu-favorites').click();
  await expect(page).toHaveURL(/\/bg\/profil\/lyubimi$/);
  await expect(menu).toBeHidden();
  await page.getByTestId('menu-open').click();
  await menu.getByRole('button', { name: t('nav.logout') }).click();
  await expect(menu).toBeHidden();
  await page.getByTestId('menu-open').click();
  await expect(menu.getByTestId('menu-login')).toBeVisible();
});

test('menü: dünyalar, Esc ve odak, dil ve tema', async ({ page }) => {
  const t = messages('tr');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${WEB.TR}/tr`);
  const open = page.getByTestId('menu-open');
  const menu = page.getByTestId('menu-panel');
  await expect(menu).toBeHidden();
  await open.click();
  await expect(menu).toBeVisible();
  for (const id of ['classifieds', 'secondhand', 'stores', 'games']) {
    await expect(menu.getByTestId(`menu-world-${id}`)).toContainText(t(`worlds.${id}.name`));
  }
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(open).toBeFocused();

  await open.click();
  await menu.getByTestId('menu-theme-dark').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await menu.getByTestId('menu-locale-bg').click();
  await expect(page).toHaveURL(/\/bg(\?.*)?$/);
  await expect(menu).toBeHidden();
  await open.click();
  await expect(menu.getByTestId('menu-register')).toHaveText(messages('bg')('nav.register'));
  await menu.getByTestId('menu-world-stores').click();
  await expect(page).toHaveURL(/\/bg\/razgledai\/magazini$/);
});

test('betik yüklenmeden açılan menü, sayfa etkileşime hazır olunca kapanmaz', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/_next/static/**/*.js', async (route) => {
    await held;
    await route.continue();
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${WEB.TR}/tr`, { waitUntil: 'commit' });
  await page.getByTestId('menu-open').click();
  const menu = page.getByTestId('menu-panel');
  await expect(menu).toBeVisible();
  release();
  // Tema düğmesi yalnızca sayfa etkileşime hazırken çalışır.
  await expect(async () => {
    await menu.getByTestId('menu-theme-dark').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark', { timeout: 500 });
  }).toPass();
  await expect(menu).toBeVisible();
});

test('JavaScript kapalıyken menü açılır ve dil bağlantısı çalışır', async ({ browser }) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 360, height: 740 },
  });
  const page = await context.newPage();
  await page.goto(`${WEB.TR}/tr`);
  await page.getByTestId('menu-open').click();
  await expect(page.getByTestId('menu-panel')).toBeVisible();
  await page.getByTestId('menu-locale-en').click();
  await expect(page).toHaveURL(/\/en(\?.*)?$/);
  await context.close();
});

test('geniş ekranda menü düğmesi yok, dil ve tema başlıkta', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto(`${WEB.TR}/tr`);
  await expect(page.getByTestId('menu-open')).toBeHidden();
  const box = (await page.getByTestId('preferences-open').boundingBox())!;
  await page.getByTestId('preferences-open').click();
  const panel = page.getByTestId('preferences-panel');
  await expect(panel).toBeVisible();
  // Pencere düğmenin altında, ekranın içinde açılır.
  const at = (await panel.boundingBox())!;
  expect(at.y).toBeGreaterThanOrEqual(box.y + box.height);
  expect(at.x + at.width).toBeLessThanOrEqual(1024);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(page.getByTestId('preferences-open')).toBeFocused();
});

test('telefonda alt menü: beş öğe, etkin sayfa, taşma yok; geniş ekranda yok', async ({ page }) => {
  const t = messages('bg');
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto(`${WEB.BG}/bg`);
  const nav = page.getByTestId('bottom-nav');
  await expect(nav).toBeVisible();
  // "İlan ver" bir kez: alt menüde, başlıkta değil.
  await expect(page.getByTestId('nav-post-listing')).toBeHidden();
  for (const id of ['home', 'search', 'post', 'messages', 'account']) {
    const box = (await nav.getByTestId(`bottom-nav-${id}`).boundingBox())!;
    expect(box.width, id).toBeGreaterThanOrEqual(44);
    expect(box.height, id).toBeGreaterThanOrEqual(44);
    expect(box.x + box.width, id).toBeLessThanOrEqual(320);
  }
  await expect(nav.getByTestId('bottom-nav-home')).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByTestId('bottom-nav-account')).toHaveText(t('nav.login'));

  // Sayfanın sonu menünün altında kalmaz.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const last = (await page.locator('footer').boundingBox())!;
  expect(last.y + last.height).toBeLessThanOrEqual((await nav.boundingBox())!.y + 1);

  // Yazarken yer kaplamaz.
  await page.getByTestId('header-search').getByRole('combobox').focus();
  await expect(nav).toBeHidden();
  await page.keyboard.press('Escape');
  await page.getByTestId('header-search').getByRole('combobox').blur();

  await nav.getByTestId('bottom-nav-search').click();
  await expect(page).toHaveURL(/\/bg\/[a-z]+$/);
  await expect(nav.getByTestId('bottom-nav-search')).toHaveAttribute('aria-current', 'page');

  await page.setViewportSize({ width: 1024, height: 800 });
  await expect(nav).toBeHidden();
  await expect(page.getByTestId('nav-post-listing')).toBeVisible();
});
