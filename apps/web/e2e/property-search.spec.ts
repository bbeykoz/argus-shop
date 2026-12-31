import { expect, test } from '@playwright/test';
import {
  chooseTheme,
  messages,
  PASSWORD,
  publishHome,
  randomDigits,
  registerAndLogin,
  uniqueEmail,
  untilIndexed,
  verifyPhone,
  WEB,
} from './support';

/** Giydirme b4: emlak paneli, haritada arama ve metrekare fiyatı. */
test('TR: panelden konut araması, haritadan ilçe, satılıkta m² fiyatı', async ({ page }) => {
  test.setTimeout(150_000);
  await registerAndLogin(page, WEB.TR, 'tr', {
    email: uniqueEmail('e2e-emlak-tr'),
    password: PASSWORD,
    displayName: 'Deniz',
  });
  const subscriber = `536${randomDigits(7)}`;
  await verifyPhone(page, 'tr', `0${subscriber}`, `+90${subscriber}`);
  const digits = randomDigits(6);
  const title = `Harita testi daire ${digits}`;
  await publishHome(page, title, { area: '125', price: '5.000.000' });
  await page.goto(`${WEB.TR}/tr/emlak/konut/satilik?q=${digits}`);
  await untilIndexed(page, () => page.getByTestId('search-results').getByText(title));

  // Tablo: 5.000.000 / 125 m² = 40.000.
  const row = page.getByTestId('listing-row').filter({ hasText: title });
  await expect(row.getByTestId('unit-price')).toContainText('40.000');

  // Panel: il ve ilçe seçilir; Enter tuşu haritayı değil aramayı açar.
  await page.goto(`${WEB.TR}/tr/emlak`);
  const panel = page.getByTestId('property-panel');
  await panel.getByLabel('İl', { exact: true }).selectOption({ label: 'İstanbul' });
  const district = panel.getByLabel('İlçe', { exact: true });
  await expect(district).toBeEnabled();
  await district.selectOption({ label: 'Kadıköy' });
  await panel.getByLabel('Emlak tipi', { exact: true }).selectOption({ label: 'Daire' });
  const words = panel.getByLabel('Mahalle ya da semt', { exact: true });
  await words.fill(digits);
  await expect(panel.getByTestId('property-count')).toContainText(/^1\s/);
  await words.press('Enter');
  await expect(page.getByTestId('search-results').getByText(title)).toBeVisible();
  await expect(page).not.toHaveURL(/view=map/);

  // Harita, telefonda da kendi kutusunda durur. Boş biçim: test karo sunucusuna bağlı kalmaz.
  await page.route(/\/styles\//, (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  const desktop = page.viewportSize()!;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${WEB.TR}/tr/emlak/konut/satilik?q=${digits}&view=map`);
  const map = page.getByTestId('map-canvas');
  await expect(map).toHaveAttribute('data-state', 'ready');
  const box = (await map.boundingBox())!;
  const canvas = (await map.locator('canvas').boundingBox())!;
  expect(Math.abs(canvas.y - box.y)).toBeLessThan(4);
  await page.setViewportSize(desktop);

  // Haritada çiz (ADR-0142): ilçenin çevresi çizilince ilanı gelir; süzgeç çipiyle kalkar.
  await page.goto(`${WEB.TR}/tr/emlak/konut/satilik?q=${digits}&view=map`);
  await expect(map).toHaveAttribute('data-state', 'ready');
  await page.getByTestId('map-draw').click();
  const layer = (await page.getByTestId('map-draw-layer').boundingBox())!;
  const corner = (x: number, y: number) =>
    [layer.x + layer.width * x, layer.y + layer.height * y] as const;
  await page.mouse.move(...corner(0.2, 0.2));
  await page.mouse.down();
  await page.mouse.move(...corner(0.8, 0.2), { steps: 5 });
  await page.mouse.move(...corner(0.8, 0.8), { steps: 5 });
  await page.mouse.move(...corner(0.2, 0.8), { steps: 5 });
  await expect(page.getByTestId('map-draw-hint')).toContainText('Bu alanda 1 ilan');
  await page.mouse.up();
  await expect(page).toHaveURL(/draw=/);
  await expect(page.getByTestId('map-drawn')).toContainText('Kadıköy');
  await expect(page.getByTestId('search-results').getByText(title)).toBeVisible();
  await page.getByTestId('active-drawn').click();
  await expect(page).not.toHaveURL(/draw=/);

  // İlçe listesinden Kadıköy, sonra o ilçenin ilanı.
  const districts = page.getByTestId('map-districts');
  await expect(districts.getByRole('listitem')).toHaveCount(1);
  await districts.getByRole('link', { name: /^Kadıköy/ }).click();
  await expect(page).toHaveURL(/view=map/);
  await expect(page.getByTestId('search-results').getByText(title)).toBeVisible();
  await page.getByTestId('map-all').click();
  await expect(page.getByTestId('map-districts')).toBeVisible();

  // Yan paneldeki süzgeç harita görünümünü kapatmaz.
  await page.getByTestId('search-apply').click();
  await expect(page).toHaveURL(/view=map/);
  await expect(page.getByTestId('map-districts')).toBeVisible();
});

test('TR: arsa sekmesi kendi alanlarını getirir, ortak seçimler kalır', async ({ page }) => {
  await page.goto(`${WEB.TR}/tr/emlak`);
  const panel = page.getByTestId('property-panel');
  await panel.getByLabel('İl', { exact: true }).selectOption({ label: 'İzmir' });
  await panel.getByLabel('Oda sayısı', { exact: true }).selectOption({ index: 1 });
  await panel.getByTestId('property-tab-land').click();
  await expect(panel.getByTestId('scene-land')).toBeVisible();
  await expect(panel.getByLabel('İl', { exact: true }).locator('option:checked')).toHaveText(
    'İzmir',
  );
  await expect(panel.getByLabel('İmar durumu', { exact: true })).toBeVisible();
  await expect(panel.getByLabel('Oda sayısı', { exact: true })).toHaveCount(0);
  await panel.getByLabel('İmar durumu', { exact: true }).selectOption({ label: 'Tarla' });
  // Tema değişince sayfa yeniden çizilir; panelde seçilenler silinmez.
  await chooseTheme(page, 'dark');
  await expect(panel.getByLabel('İl', { exact: true }).locator('option:checked')).toHaveText(
    'İzmir',
  );
  await expect(
    panel.getByLabel('İmar durumu', { exact: true }).locator('option:checked'),
  ).toHaveText('Tarla');
  await panel.getByTestId('property-submit').click();
  await expect(page).toHaveURL(/\/tr\/emlak\/arsa\/arsa-satilik.*\?/);
  await expect(page).not.toHaveURL(/rooms/);
});

test('BG: emlak paneli Bulgarca', async ({ page }) => {
  const t = messages('bg');
  await page.goto(`${WEB.BG}/bg/imoti`);
  const panel = page.getByTestId('property-panel');
  await expect(panel.getByRole('heading', { name: t('search.property.title') })).toBeVisible();
  await expect(panel.getByTestId('property-tab-land')).toHaveText('Парцели и земя');
  await panel.getByTestId('property-map').click();
  await expect(page).toHaveURL(/view=map/);
  await expect(page.getByTestId('search-map').or(page.getByText(t('search.empty')))).toBeVisible();
});

test.describe('betik kapalı', () => {
  test.use({ javaScriptEnabled: false });

  test('emlak paneli aramayı kategori adresinde açar', async ({ page }) => {
    await page.goto(`${WEB.TR}/tr/emlak?tab=commercial`);
    const panel = page.getByTestId('property-panel');
    await expect(panel.getByTestId('property-tab-commercial')).toHaveAttribute(
      'aria-current',
      'page',
    );
    await panel.getByLabel('Emlak tipi', { exact: true }).selectOption({ label: 'Ofis ve büro' });
    await panel.getByTestId('property-submit').click();
    await expect(page).toHaveURL(/\/tr\/emlak\/isyeri\/isyeri-satilik/);
    await expect(page).toHaveURL(/office/);
  });
});
