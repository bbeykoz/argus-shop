import { expect, test } from '@playwright/test';
import { messages, WEB } from './support';

const DEPARTMENTS = 11;

test.describe('geniş ekran', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('TR: bölüm paneli açılır, seçenek mağaza ürünlerine gider, çubuk orada da durur', async ({
    page,
  }) => {
    const t = messages('tr');
    await page.goto(`${WEB.TR}/tr/kesfet/magazalar`);
    const bar = page.getByTestId('store-toolbar');
    await expect(bar.getByTestId('departments-bar').getByRole('link')).toHaveCount(DEPARTMENTS);
    // Bölümler yalnızca addır ve hepsi kaydırmadan sığar (görsel 4). Raf düğmelerinin simgesi ayrı.
    await expect(bar.locator('[data-testid^="department-"] svg')).toHaveCount(0);
    expect(
      await bar
        .getByTestId('departments-bar')
        .evaluate((list) => list.scrollWidth - list.clientWidth),
    ).toBeLessThanOrEqual(0);
    await expect(page.getByTestId('store-chips').getByRole('link')).toHaveCount(8);
    await expect(page.getByTestId('departments-panel')).toBeHidden();
    // Kökler yalnızca bölümlerde: genel kategori karoları ve menü şeridi mağazalarda çizilmez.
    await expect(page.getByTestId('world-categories')).toHaveCount(0);
    await expect(page.getByTestId('world-strip')).toHaveCount(0);

    await bar.getByTestId('department-men').hover();
    const panel = page.getByTestId('departments-panel');
    const content = panel.getByTestId('department-content');
    await expect(content).toHaveAttribute('data-department', 'men');
    await expect(content.getByTestId('department-fresh')).toHaveAttribute('aria-busy', 'false');

    // Soldaki listeden başka bölüm.
    await panel.getByTestId('departments-list-women').hover();
    await expect(content).toHaveAttribute('data-department', 'women');

    // "Daha Fazla Gör" yerinde açar.
    const group = content
      .locator('[data-testid^="department-group-"]')
      .filter({ has: page.getByTestId('department-more') })
      .first();
    await expect(group.getByTestId('department-option')).toHaveCount(5);
    await group.getByTestId('department-more').click();
    expect(await group.getByTestId('department-option').count()).toBeGreaterThan(5);
    await expect(group.getByTestId('department-more')).toHaveAttribute('aria-expanded', 'true');

    const option = group.getByTestId('department-option').last();
    const name = (await option.textContent())!.trim();
    await option.click();
    await expect(page).toHaveURL(/[?&]store=1/);
    await expect(page.getByTestId('category-title')).toHaveText(name);
    await expect(page.getByTestId('store-toolbar')).toBeVisible();
    await expect(page.getByTestId('store-chips')).toBeVisible();
    const crumbs = page.getByRole('navigation', { name: t('search.breadcrumb') });
    await expect(crumbs.getByRole('link').first()).toHaveText(t('worlds.stores.name'));
  });

  test('TR: bölüm sayfası, klavye ile açma ve Esc', async ({ page }) => {
    const t = messages('tr');
    await page.goto(`${WEB.TR}/tr/kesfet/magazalar`);
    await page.getByTestId('department-cosmetics').click();
    await expect(page).toHaveURL(/dept=cosmetics/);
    await expect(page.getByTestId('search-title')).toHaveText(t('departments.names.cosmetics'));
    await expect(page.getByTestId('department-cosmetics')).toHaveAttribute('aria-current', 'page');

    const button = page.getByTestId('departments-button');
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('departments-list-cosmetics')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(button).toBeFocused();

    await page.getByTestId('shelf-drops').click();
    await expect(page.getByTestId('search-title')).toHaveText(t('storefront.priceDrops'));
    await expect(page.getByTestId('shelf-drops')).toHaveAttribute('aria-current', 'page');
  });

  test('TR: yeni gelenler alınamazsa "ürün yok" denmez, sonraki açılışta yeniden istenir', async ({
    page,
  }) => {
    let fail = true;
    await page.route('**/api/departments/men?**', (route) =>
      fail ? route.fulfill({ status: 502 }) : route.continue(),
    );
    await page.goto(`${WEB.TR}/tr/kesfet/magazalar`);
    await page.getByTestId('department-men').hover();
    const panel = page.getByTestId('departments-panel');
    await expect(panel.getByTestId('department-content')).toHaveAttribute('data-department', 'men');
    await expect(panel.getByTestId('department-fresh')).toHaveCount(0);
    fail = false;
    await page.keyboard.press('Escape');
    await page.getByTestId('department-women').hover();
    await page.getByTestId('department-men').hover();
    await expect(panel.getByTestId('department-fresh')).toHaveAttribute('aria-busy', 'false');
  });

  test('TR: çubuk yalnızca mağaza görünümünde', async ({ page }) => {
    await page.goto(`${WEB.TR}/tr/arama`);
    await expect(page.getByTestId('search-title')).toBeVisible();
    await expect(page.getByTestId('store-toolbar')).toHaveCount(0);
    // Yalnızca mağazaların kategorisi süzgeçsiz adresinde de mağaza görünümüdür.
    await page.goto(`${WEB.TR}/tr/kozmetik`);
    await expect(page.getByTestId('store-toolbar')).toBeVisible();
  });
});

for (const [market, locale, path] of [
  ['TR', 'tr', '/tr/kesfet/magazalar'],
  ['BG', 'bg', '/bg/razgledai/magazini'],
] as const) {
  test(`${market} telefon: bölümler tam ekran açılır, sayfa yana taşmaz`, async ({ page }) => {
    const t = messages(locale);
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(`${WEB[market]}${path}`);
    const overflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(await overflow()).toBeLessThanOrEqual(0);

    await page.getByTestId('departments-button').click();
    const dialog = page.getByTestId('departments-dialog');
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate((el) => el.getBoundingClientRect().width)).toBe(390);
    await dialog.getByTestId('departments-list-electronics').click();
    await expect(dialog.getByTestId('department-content')).toHaveAttribute(
      'data-department',
      'electronics',
    );
    await expect(dialog.getByRole('heading', { level: 3 })).toHaveText(
      t('departments.names.electronics'),
    );
    await dialog.getByTestId('departments-close').click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('departments-button')).toBeFocused();

    // Sayfadan ayrılınca kapanır: geri dönüşte menü sayfayı örtmez.
    await page.getByTestId('departments-button').click();
    await expect(dialog).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
    await expect(dialog).toBeHidden();
  });
}
