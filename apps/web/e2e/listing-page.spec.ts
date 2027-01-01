import { expect, test } from '@playwright/test';
import {
  accountNav,
  messages,
  PASSWORD,
  randomDigits,
  publishEpin,
  registerAndLogin,
  uniqueEmail,
  untilIndexed,
  WEB,
} from './support';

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

  // Girişsiz ziyaretçi: kalp giriş sayfasına götürür. Satıcı kod yüklemediği için stok 0'dır:
  // satın alma düğmesi yerine stok durumu yazar (e3); düğmenin kendisi `digital.spec`te.
  const anonymous = await browser.newPage();
  await anonymous.goto(url);
  await expect(anonymous.getByTestId('game-stock')).toHaveAttribute('data-stock', '0');
  await expect(anonymous.getByTestId('safe-pay')).toHaveCount(0);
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
  // İlan notu (ADR-0146): favoride olmayan ilana yazılınca ilan favoriye de eklenir.
  await expect(heart).toHaveAttribute('aria-pressed', 'false');
  await buyer.getByTestId('listing-note-add').click();
  await buyer.getByTestId('listing-note-text').fill('Да питам за срока');
  await buyer.getByTestId('listing-note-save').click();
  await expect(buyer.getByTestId('listing-note')).toContainText('Да питам за срока');
  await expect(heart).toHaveAttribute('aria-pressed', 'true');

  // Telefonda işlem çubuğu alt menünün yerindedir; "Mesaj" ileti alanını açar, yazarken gizlenir.
  await buyer.setViewportSize({ width: 390, height: 844 });
  const bar = buyer.getByTestId('listing-bar');
  await expect(bar).toContainText('12,50');
  await expect(buyer.getByTestId('bottom-nav')).toBeHidden();
  await bar.getByTestId('bar-message').click();
  await expect(buyer.locator('#contact-text')).toBeFocused();
  await expect(buyer.locator('#contact-text')).toBeInViewport();
  await expect(bar).toBeHidden();
  await buyer.setViewportSize({ width: 1280, height: 720 });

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
  // Nottaki kelimeyle arama; Latin harfle de bulur. Uymayan aramada liste boştur.
  const search = buyer.getByTestId('list-search-input');
  await search.fill('sroka');
  await buyer.getByTestId('list-search-submit').click();
  await expect(buyer).toHaveURL(/\?q=sroka/);
  await expect(favorites.getByTestId('listing-note')).toContainText('Да питам за срока');
  await search.fill('няма такова');
  await buyer.getByTestId('list-search-submit').click();
  await expect(buyer.getByTestId('no-favorites')).toBeVisible();
  await buyer.getByTestId('list-search-clear').click();
  await buyer.getByTestId('favorites-sort').selectOption('drop');
  await expect(buyer).toHaveURL(/sort=drop/);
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
  await buyer
    .getByTestId('game-sorts')
    .getByRole('link', { name: t('search.sorts.priceAsc'), exact: true })
    .click();
  await expect(buyer).toHaveURL(/sort=priceAsc$/);
  // Seçilen sıra süzgeç formunda da korunur.
  const filters = buyer.getByTestId('search-filters');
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
  await buyer.getByTestId('header-search').getByRole('combobox').fill(title);
  await buyer.getByTestId('header-search').locator('button[type=submit]').click();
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
