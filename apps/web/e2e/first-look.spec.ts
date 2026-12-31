import { expect, test, type Page } from '@playwright/test';
import { messages, WEB } from './support';

/** Göze çarpanlar 6 (ADR-0135): site simgesi, paylaşım görselleri ve bütçe bulucu. */

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

async function shareImageOf(page: Page, url: string) {
  await page.goto(url);
  const image = await page.locator('meta[property="og:image"]').getAttribute('content');
  // Adres sitenin gerçek alan adıyladır; testte aynı yol yerel adresten istenir.
  const { pathname, search } = new URL(image!);
  const response = await page.request.get(new URL(pathname + search, url).href);
  expect(response.status(), pathname).toBe(200);
  expect(response.headers()['content-type']).toBe('image/png');
  expect(response.headers()['cross-origin-resource-policy']).toBe('cross-origin');
  const body = await response.body();
  expect(body.subarray(0, 4).equals(PNG)).toBe(true);
  expect([body.readUInt32BE(16), body.readUInt32BE(20)]).toEqual([1200, 630]);
  return pathname;
}

test('sayfaların paylaşım görseli var, konusu sayfaya göre değişir', async ({ page }) => {
  expect(await shareImageOf(page, `${WEB.TR}/tr`)).toBe('/share/tr/home.png');
  expect(await shareImageOf(page, `${WEB.TR}/tr/kesfet/oyun`)).toBe('/share/tr/world-games.png');
  expect(await shareImageOf(page, `${WEB.TR}/tr/vasita/otomobil`)).toBe(
    '/share/tr/category-vehicles.cars.png',
  );
  expect(await shareImageOf(page, `${WEB.BG}/bg/razgledai/vtora-raka`)).toBe(
    '/share/bg/world-secondhand.png',
  );
  const unknown = await page.request.get(`${WEB.TR}/share/tr/category-yok.png`);
  expect(unknown.status()).toBe(404);
});

test('site simgesi bağlıdır ve açılır', async ({ page }) => {
  await page.goto(`${WEB.TR}/tr`);
  const icons = page.locator('link[rel="icon"], link[rel="apple-touch-icon"]');
  expect(await icons.count()).toBeGreaterThanOrEqual(2);
  for (const icon of await icons.all()) {
    const href = new URL((await icon.getAttribute('href'))!, page.url()).href;
    const response = await page.request.get(href);
    expect(response.status(), href).toBe(200);
    expect(response.headers()['content-type']).toMatch(/^image\//);
  }
});

test('TR: bütçe kaydırılınca sayı değişir, bağlantı süzülmüş listeyi açar', async ({ page }) => {
  const t = messages('tr');
  await page.goto(`${WEB.TR}/tr/kesfet/vasita-emlak`);
  const finder = page.getByTestId('budget-finder');
  const amount = finder.getByTestId('budget-amount');
  const range = finder.getByTestId('budget-range');
  await expect(amount).toHaveText('₺2.000.000');
  const cars = finder.getByTestId('budget-group-vehicles.cars');
  await expect(cars.getByTestId('budget-count')).toHaveText(/^\d/);

  await expect(async () => {
    await range.press('End');
    await expect(amount).toHaveText('₺25.000.000', { timeout: 500 });
  }).toPass();
  await expect(finder.getByTestId('budget-groups')).toHaveAttribute('aria-busy', 'false');
  await expect(range).toHaveValue('12');

  await finder.getByTestId('budget-mode-rent').click();
  await expect(amount).toHaveText(t('budget.monthly').replace('{amount}', '₺30.000'));
  await expect(finder.getByTestId('budget-group-realEstate.housing.rent')).toBeVisible();
  await expect(cars).toHaveCount(0);

  await finder.getByTestId('budget-mode-buy').click();
  await cars.getByRole('link').first().click();
  await expect(page).toHaveURL(/\/tr\/vasita\/otomobil\?max=/);
});

test('bütçe adresi yalnızca bu sitenin sayfalarına ve ölçekteki duraklara yanıt verir', async ({
  page,
}) => {
  await page.goto(`${WEB.BG}/bg`);
  const status = (query: string) =>
    page.evaluate(async (q) => (await fetch(`/api/budget?${q}`)).status, query);
  await expect(status('mode=rent&step=0&locale=bg')).resolves.toBe(200);
  await expect(status('mode=rent&step=99&locale=bg')).resolves.toBe(400);
  await expect(status('mode=x&step=0&locale=bg')).resolves.toBe(400);
  await expect(status('mode=buy&step=0&locale=de')).resolves.toBe(400);
  const outside = await page.request.get(`${WEB.BG}/api/budget?mode=buy&step=0&locale=bg`, {
    headers: { 'Sec-Fetch-Site': 'cross-site' },
  });
  expect(outside.status()).toBe(403);
});
