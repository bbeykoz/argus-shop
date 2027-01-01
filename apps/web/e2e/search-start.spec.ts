import { expect, test, type Page } from '@playwright/test';
import { messages, WEB } from './support';

/** Boş arama kutusunun önerileri (ADR-0110). Yanıt sabit: ilanların sırası teste bağlı olmasın. */
const listing = (n: number, patch: object = {}) => ({
  id: `0190a000-0000-7000-8000-00000000000${n}`,
  slug: 'ornek-ilan',
  title: `Örnek ilan ${n}`,
  price: { amountMinor: 200_00, currency: 'TRY' },
  previousPrice: null,
  cover: null,
  place: 'Kadıköy',
  ...patch,
});
const ANSWERS = {
  store: {
    scope: 'store',
    stores: [
      {
        slug: 'ornek-magaza',
        name: 'Örnek Mağaza',
        city: null,
        logoUrl: null,
        followers: 3,
        rating: null,
        reviewCount: 0,
        verified: true,
      },
    ],
    popular: [listing(1)],
    trends: ['kışlık mont', 'iphone 15'],
    drops: [listing(2, { previousPrice: { amountMinor: 299_00, currency: 'TRY' } })],
  },
  general: {
    scope: 'general',
    topics: [
      {
        id: '0190a000-0000-7000-8000-000000000009',
        name: 'Otomobil',
        icon: 'car',
        path: ['vasita', 'otomobil'],
        count: 12,
        listings: [listing(3), listing(4)],
      },
    ],
  },
} as const;

async function fixedAnswers(page: Page) {
  await page.route('**/api/suggest/start?*', (route) => {
    const scope = new URL(route.request().url()).searchParams.get('scope') as keyof typeof ANSWERS;
    return route.fulfill({ json: ANSWERS[scope] });
  });
}

test('TR: boş başlık araması mağaza, önerilen ve indirimli ürünleri açar', async ({ page }) => {
  await fixedAnswers(page);
  await page.goto(`${WEB.TR}/tr/kesfet/magazalar`);
  const input = page.getByTestId('header-search').getByRole('combobox');
  const panel = page.getByTestId('search-start');
  await expect(panel).toHaveCount(0);
  await expect(async () => {
    await input.click();
    await expect(panel).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(panel.getByTestId('search-start-stores')).toContainText('Örnek Mağaza');
  await expect(panel.getByTestId('search-start-popular')).toContainText('Örnek ilan 1');
  const trend = panel.getByTestId('trend-searches').getByRole('link');
  await expect(trend).toHaveCount(2);
  await expect(trend.first()).toHaveAttribute('href', /\/tr\/arama\?q=k%C4%B1%C5%9Fl%C4%B1k/);
  const drops = panel.getByTestId('search-start-drops');
  await expect(drops).toContainText('−%33');
  await expect(drops.locator('s')).toHaveText(/299$/);

  // Yazınca öneri paneli gelir, silince geri döner; Esc kapatır, odak kutuda kalır.
  await input.fill('zzzz');
  await expect(panel).toHaveCount(0);
  await input.fill('');
  await expect(panel).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(input).toBeFocused();

  // Metin varken Esc önerileri kapatır; metin silinip panel yeniden açılmaz.
  await input.pressSequentially('zz');
  await page.keyboard.press('Escape');
  await expect(input).toHaveAttribute('aria-expanded', 'false');
  await expect(panel).toHaveCount(0);
  await input.fill('');

  // Yavaş tıklama: basılı tutarken panel kapanmaz, başlığa basınca da.
  await input.click();
  await panel.getByTestId('search-start-stores').getByRole('heading').click({ delay: 400 });
  await page.waitForTimeout(300);
  await expect(panel).toBeVisible();

  // Klavyeyle panele geçince açık kalır.
  await input.click();
  await expect(panel).toBeVisible();
  // Kamera düğmesi, Ara düğmesi, sonra panel.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(300);
  await expect(panel).toBeVisible();
});

test('TR: ana sayfa araması gerçek ilanlı kategorileri açar', async ({ page }) => {
  await fixedAnswers(page);
  await page.goto(`${WEB.TR}/tr`);
  const input = page.getByTestId('header-search').getByRole('combobox');
  const panel = page.getByTestId('search-start');
  await expect(async () => {
    await input.click();
    await expect(panel).toBeVisible({ timeout: 1000 });
  }).toPass();
  const topic = panel.getByTestId('search-start-topic');
  await expect(topic).toContainText('Otomobil');
  await expect(topic.getByTestId('search-start-listing')).toHaveCount(2);
  await topic.getByRole('link', { name: /Otomobil/ }).click();
  await expect(page).toHaveURL(/\/tr\/vasita\/otomobil$/);
  await expect(panel).toHaveCount(0);
});

test('BG: son aramalar bu tarayıcıda hatırlanır ve temizlenir', async ({ page }) => {
  const t = messages('bg');
  await page.goto(`${WEB.BG}/bg`);
  const form = page.getByTestId('header-search');
  const input = form.getByRole('combobox');
  const recent = page.getByTestId('search-start-recent');
  await expect(async () => {
    await input.click();
    await expect(input).toHaveAttribute('aria-expanded', 'true', { timeout: 1000 });
  }).toPass();
  await input.fill('зимни гуми');
  await form.locator('button[type=submit]').click();
  await expect(page).toHaveURL(/\/bg\/tarsene\?q=/);
  await expect(async () => {
    await input.fill('');
    await input.click();
    await expect(recent).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(recent.getByRole('link', { name: 'зимни гуми' })).toBeVisible();
  // Klavyeyle temizlenir: düğme kaybolunca odak kutuya döner, Esc paneli kapatır.
  await recent.getByRole('button', { name: t('nav.start.forget') }).press('Enter');
  await expect(recent).toHaveCount(0);
  await expect(input).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(input).toHaveAttribute('aria-expanded', 'false');
});

test('öneri adresi yalnızca sitenin kendi sayfalarına yanıt verir', async ({ page }) => {
  await page.goto(`${WEB.TR}/tr`);
  const status = (query: string) =>
    page.evaluate(async (q) => (await fetch(`/api/suggest/start?${q}`)).status, query);
  await expect(status('scope=store&locale=tr')).resolves.toBe(200);
  await expect(status('scope=general&locale=tr')).resolves.toBe(200);
  await expect(status('scope=x&locale=tr')).resolves.toBe(400);
  await expect(status('scope=store&locale=de')).resolves.toBe(400);
  const outside = await page.request.get(`${WEB.TR}/api/suggest/start?scope=store&locale=tr`, {
    headers: { 'Sec-Fetch-Site': 'cross-site' },
  });
  expect(outside.status()).toBe(403);
});
