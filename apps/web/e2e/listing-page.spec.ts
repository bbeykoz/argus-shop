import { expect, test, type Page } from '@playwright/test';
import {
  accountNav,
  messages,
  randomDigits,
  registerAndLogin,
  uniqueEmail,
  untilIndexed,
  verifyPhone,
  WEB,
} from './support';

const PASSWORD = 'E2e-Test-Parola-2026';

/** Telefonu doğrulanmış BG satıcısı bir e-pin ilanı yayınlar; ilan sayfasının adresini döner. */
async function publishEpin(page: Page, title: string): Promise<string> {
  const t = messages('bg');
  await registerAndLogin(page, WEB.BG, 'bg', {
    email: uniqueEmail('e2e-satici-bg'),
    password: PASSWORD,
    displayName: 'Георги',
  });
  const subscriber = `88${randomDigits(7)}`;
  await verifyPhone(page, 'bg', `0${subscriber}`, `+359${subscriber}`);

  await page.getByTestId('nav-post-listing').click();
  await page
    .getByTestId('category-level')
    .getByRole('button', { name: 'Игри и дигитални продукти' })
    .click();
  await page.getByTestId('category-level').getByRole('button', { name: 'Е-пин кодове' }).click();
  await page.getByLabel(t('wizard.details.titleLabel'), { exact: true }).fill(title);
  await page
    .getByLabel(t('wizard.details.descriptionLabel'), { exact: true })
    .fill('Моментална доставка на кода след плащане през платформата.');
  await page
    .getByLabel('Доставка', { exact: true })
    .selectOption({ label: 'Моментална автоматична доставка' });
  await page.getByLabel('Игра', { exact: true }).selectOption({ label: 'Valorant' });
  await page.getByLabel('Пакет / стойност', { exact: true }).fill('1000 VP');
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=photos/);
  await page.getByTestId('step-next').click();
  await page.getByLabel(t('wizard.price.label'), { exact: true }).fill('12,50');
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=delivery/);
  await page.getByTestId('safe-payment').check();
  await page.getByTestId('step-next').click();
  await page.getByTestId('publish').click();
  await expect(page.getByTestId('published-notice')).toBeVisible();

  // İlanlarım'daki başlık ilan sayfasına götürür.
  await page.getByTestId('my-listings').getByRole('link', { name: title }).click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  return page.url();
}

test('BG: ilan sayfası (SEO), favori, şikâyet ve kayıtlı arama', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const t = messages('bg');
  const tListing = messages('bg', 'listing');
  const title = `Valorant код ${randomDigits(5)}`;
  const url = await publishEpin(page, title);
  expect(new URL(url).pathname).toMatch(/^\/bg\/obyava\/valorant-kod-\d+-[0-9a-f-]{36}$/);

  // Satıcı: düzenleme bağlantısı var, kalp ve şikâyet yok; ödeme kapalıyken düğme gizli.
  await expect(page.getByTestId('owner-edit')).toBeVisible();
  const actions = page.getByTestId('listing-actions');
  await expect(actions.getByTestId('favorite-button')).toHaveCount(0);
  await expect(actions.getByTestId('report-open')).toHaveCount(0);
  await expect(page.getByTestId('safe-pay')).toHaveCount(0);

  // SEO: canonical, hreflang (üç dil + x-default), Open Graph, schema.org Product.
  const head = page.locator('head');
  await expect(head.locator('link[rel="canonical"]')).toHaveAttribute('href', url);
  for (const lang of ['tr', 'bg', 'en', 'x-default']) {
    await expect(head.locator(`link[rel="alternate"][hreflang="${lang}"]`)).toHaveCount(1);
  }
  await expect(head.locator('link[hreflang="tr"]')).toHaveAttribute('href', /\/tr\/ilan\//);
  await expect(head.locator('meta[property="og:title"]')).toHaveAttribute('content', title);
  const ld = JSON.parse(
    (await page.locator('script[type="application/ld+json"]').textContent()) ?? '{}',
  );
  expect(ld).toMatchObject({
    '@type': 'Product',
    name: title,
    offers: { price: '12.50', priceCurrency: 'EUR' },
  });

  // Eski veya eksik başlık parçası kanonik adrese yönlenir.
  const id = url.slice(-36);
  await page.goto(`${WEB.BG}/bg/obyava/${id}`);
  await expect(page).toHaveURL(url);

  // Girişsiz ziyaretçi: kalp giriş sayfasına götürür; Güvenli Öde notu görünür.
  const anonymous = await browser.newPage();
  await anonymous.goto(url);
  await expect(anonymous.getByTestId('safe-pay-unavailable')).toHaveText(
    t('listingPage.safePaySoon'),
  );
  await anonymous.getByTestId('listing-actions').getByTestId('favorite-login').click();
  await expect(anonymous).toHaveURL(/\/bg\/vhod\?next=/);
  await anonymous.close();

  // Alıcı: favori, şikâyet, kategori sayfasından kayıtlı arama.
  const buyerContext = await browser.newContext();
  const buyer = await buyerContext.newPage();
  await registerAndLogin(buyer, WEB.BG, 'bg', {
    email: uniqueEmail('e2e-alici-bg'),
    password: PASSWORD,
    displayName: 'Ива',
  });
  await buyer.goto(url);
  const heart = buyer.getByTestId('listing-actions').getByTestId('favorite-button');
  await heart.click();
  await expect(heart).toHaveAttribute('aria-pressed', 'true');

  await buyer.getByTestId('report-open').click();
  const form = buyer.getByTestId('report-form');
  await form.getByLabel(tListing('reports.reasons.OTHER'), { exact: true }).check();
  await form.getByRole('button', { name: t('report.submit') }).click();
  await expect(form.getByRole('alert').first()).toBeVisible();
  await form.getByLabel(t('report.note'), { exact: true }).fill('Кодът вероятно е използван.');
  await form.getByRole('button', { name: t('report.submit') }).click();
  await expect(buyer.getByText(t('report.sent'))).toBeVisible();
  await buyer.keyboard.press('Escape');

  await buyer.goto(`${WEB.BG}/bg/profil`);
  await accountNav(buyer, 'bg', 'favorites').click();
  await expect(buyer).toHaveURL(`${WEB.BG}/bg/profil/lyubimi`);
  const favorites = buyer.getByTestId('favorites');
  await expect(favorites.getByText(title)).toBeVisible();
  await favorites.getByTestId('favorite-notify').uncheck();
  await favorites.getByTestId('favorite-remove').click();
  await expect(buyer.getByTestId('no-favorites')).toBeVisible();

  // Kategori sayfası: ilan listede; filtrelerle arama kaydedilir.
  await buyer.goto(url);
  await buyer
    .getByRole('navigation', { name: t('listingPage.breadcrumb') })
    .getByRole('link', { name: 'Е-пин кодове' })
    .click();
  await expect(buyer.getByTestId('category-title')).toHaveText('Е-пин кодове');
  await untilIndexed(buyer, () => buyer.getByTestId('search-results').getByText(title));
  const filters = buyer.getByTestId('search-filters');
  await filters.getByLabel(t('search.sort'), { exact: true }).selectOption('priceAsc');
  await filters.getByRole('button', { name: t('search.apply') }).click();
  // Boş süzgeçler adresten atılır; kategori yolu kökte.
  await expect(buyer).toHaveURL(/\/bg\/[a-z0-9-]+\/[a-z0-9-]+\?sort=priceAsc$/);
  await buyer.getByTestId('save-search').locator('summary').click();
  await buyer.getByLabel(t('savedSearches.name'), { exact: true }).fill('Евтини кодове');
  await buyer.getByRole('button', { name: t('savedSearches.submit') }).click();
  await expect(buyer.getByText(t('savedSearches.saved'))).toBeVisible();
  const categoryUrl = buyer.url();

  await buyer.goto(`${WEB.BG}/bg/profil/tarseniya`);
  await expect(buyer.getByTestId('saved-search-name')).toHaveText('Евтини кодове');
  await buyer.getByTestId('saved-search-open').click();
  await expect(buyer).toHaveURL(categoryUrl);
  await expect(buyer.getByTestId('category-title')).toHaveText('Е-пин кодове');

  // Ana sayfa: son gezilenler (yalnızca tarayıcıda), son eklenenler ve arama kutusu.
  await buyer.goto(`${WEB.BG}/bg`);
  await expect(buyer.getByTestId('recently-viewed').getByText(title)).toBeVisible();
  await expect(buyer.getByTestId('home-latest')).toBeVisible();
  await buyer.getByTestId('home-search').getByRole('searchbox').fill(title);
  await buyer.getByTestId('home-search').getByRole('button').click();
  await expect(buyer.getByTestId('search-results').getByText(title)).toBeVisible();
  await buyer.goto(`${WEB.BG}/bg`);
  await buyer.getByRole('button', { name: t('home.recentClear') }).click();
  await expect(buyer.getByTestId('recently-viewed')).toHaveCount(0);

  // Site haritası: robots.txt dizini gösterir; dizindeki son gün dosyasında ilan var.
  const robots = await (await buyer.request.get(`${WEB.BG}/robots.txt`)).text();
  expect(robots).toMatch(/^Sitemap: .+\/sitemap\.xml$/m);
  expect(robots).toContain('Disallow: /bg/profil');
  const index = await (await buyer.request.get(`${WEB.BG}/sitemap.xml`)).text();
  expect(index).toContain('/sitemaps/bg/categories.xml');
  const files = [...index.matchAll(/<loc>[^<]*(\/sitemaps\/bg\/listings-[\d-]+\.xml)<\/loc>/g)];
  const day = await buyer.request.get(`${WEB.BG}${files.at(-1)![1]}`);
  expect(day.headers()['content-type']).toContain('application/xml');
  const dayXml = await day.text();
  expect(dayXml).toContain(`<loc>${new URL(url).origin}${new URL(url).pathname}</loc>`);
  expect(dayXml).toContain('hreflang="x-default"');
  await buyerContext.close();
});
