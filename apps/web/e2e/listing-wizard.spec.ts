import { expect, test } from '@playwright/test';
import {
  accountNav,
  blockPng,
  messages,
  randomDigits,
  registerAndLogin,
  uniqueEmail,
  untilIndexed,
  verifyPhone,
  WEB,
} from './support';

const PASSWORD = 'E2e-Test-Parola-2026';

test('TR: kıyafet ilanı sihirbazla (arama, alanlar, fotoğraf, fiyat, konum, teslimat) yayında', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const t = messages('tr');
  const tListing = messages('tr', 'listing');
  await registerAndLogin(page, WEB.TR, 'tr', {
    email: uniqueEmail('e2e-ilan-tr'),
    password: PASSWORD,
    displayName: 'Elif',
  });
  const subscriber = `532${randomDigits(7)}`;
  await verifyPhone(page, 'tr', `0${subscriber}`, `+90${subscriber}`);

  // Kategori: arama Türkçe harflerden bağımsız.
  await page.getByTestId('nav-post-listing').click();
  await page.getByLabel(t('wizard.category.search'), { exact: true }).fill('kadin moda');
  await page.getByTestId('category-results').getByRole('button').first().click();
  await expect(page.getByTestId('chosen-category')).toContainText('Moda › Kadın');

  // Bilgiler: şemadan gelen alanlar (kullanım durumu, beden). Eksik alan istemcide yakalanır.
  const title = `Az kullanılmış kırmızı elbise ${randomDigits(4)}`;
  await page.getByLabel(t('wizard.details.titleLabel'), { exact: true }).fill(title);
  await page
    .getByLabel(t('wizard.details.descriptionLabel'), { exact: true })
    .fill('Bir kez giyildi, lekesi ve yırtığı yok. Kargo ile gönderebilirim.');
  await page.getByTestId('step-next').click();
  await expect(page.getByText(t('wizard.details.required')).first()).toBeVisible();
  await page
    .getByLabel('Kullanım durumu', { exact: true })
    .selectOption({ label: 'Az kullanılmış' });
  await page.getByLabel('Beden', { exact: true }).selectOption({ label: 'M' });
  await page.getByTestId('step-next').click();

  // Fotoğraf: istemcide JPEG'e çevrilir, yüklenir, sunucuda işlenir.
  await expect(page).toHaveURL(/step=photos/);
  await page
    .getByTestId('photo-input')
    .setInputFiles({ name: 'elbise.png', mimeType: 'image/png', buffer: blockPng() });
  await expect(page.getByTestId('photo-item')).toHaveAttribute('data-status', 'READY', {
    timeout: 30_000,
  });
  await page.getByTestId('step-next').click();

  // Fiyat Türkçe biçimiyle.
  await expect(page).toHaveURL(/step=price/);
  await page.getByLabel(t('wizard.price.label'), { exact: true }).fill('1.250,50');
  await page.getByLabel(t('wizard.price.negotiable'), { exact: true }).check();
  await page.getByTestId('step-next').click();

  // Konum: il → ilçe, mahalle serbest metin.
  await expect(page).toHaveURL(/step=location/);
  await page.getByLabel(t('wizard.location.levels.TR.1'), { exact: true }).selectOption({
    label: 'İstanbul',
  });
  const district = page.getByLabel(t('wizard.location.levels.TR.2'), { exact: true });
  await expect(district.locator('option', { hasText: 'Kadıköy' })).toHaveCount(1);
  await district.selectOption({ label: 'Kadıköy' });
  await page.getByLabel(t('wizard.location.neighborhood'), { exact: true }).fill('Moda');
  await page.getByTestId('step-next').click();

  // Teslimat ve Güvenli Öde.
  await expect(page).toHaveURL(/step=delivery/);
  await page.getByLabel(tListing('delivery.SHIPPING'), { exact: true }).check();
  await page.getByTestId('safe-payment').check();
  await page.getByTestId('step-next').click();

  // Önizleme ve yayın (otomatik moderasyon: temiz ilan doğrudan yayına çıkar).
  await expect(page).toHaveURL(/step=preview/);
  await expect(page.getByTestId('preview-title')).toHaveText(title);
  await expect(page.getByTestId('preview-price')).toContainText('1.250,50');
  await page.getByTestId('publish').click();
  await expect(page.getByTestId('published-notice')).toHaveText(t('myListings.published.active'));
  expect(new URL(page.url()).pathname).toBe('/tr/hesabim/ilanlar');
  const row = page.getByTestId('my-listings').locator('li').first();
  await expect(row.getByTestId('my-listing-title')).toHaveText(title);
  await expect(row).toHaveAttribute('data-status', 'ACTIVE');

  // Yayından kaldır ve yeniden yayına al.
  await row.getByTestId('action-deactivate').click();
  await expect(row).toHaveAttribute('data-status', 'PASSIVE');
  await row.getByTestId('action-activate').click();
  await expect(row).toHaveAttribute('data-status', 'ACTIVE');

  // Toplu işlem: seçince çubuk açılır, yüzdeyle yeni fiyat önce gösterilir sonra uygulanır.
  await expect(page.getByTestId('bulk-bar')).toBeHidden();
  await page.getByTestId('bulk-all').check();
  await page.getByTestId('bulk-price').click();
  await page.getByTestId('bulk-percent').fill('95');
  await expect(page.getByTestId('bulk-price-apply')).toBeDisabled();
  await page.getByTestId('bulk-percent').fill('10');
  await expect(page.getByTestId('bulk-preview')).toContainText('1.125,00');
  await page.getByTestId('bulk-price-apply').click();
  await expect(page.getByTestId('bulk-done')).toBeVisible();
  await expect(row).toContainText('1.125,00');
  await expect(page.getByTestId('bulk-bar')).toBeHidden();
  await row.getByTestId('bulk-select').check();
  await page.getByTestId('bulk-deactivate').click();
  await expect(row).toHaveAttribute('data-status', 'PASSIVE');
  await page.getByTestId('bulk-all').check();
  await page.getByTestId('bulk-activate').click();
  await expect(row).toHaveAttribute('data-status', 'ACTIVE');

  // Satış özeti: yeni ilan listede, tek fotoğraf için öneri var.
  await page.getByTestId('sales-link').click();
  await expect(page.getByTestId('sales-views')).toBeVisible();
  await expect(page.getByTestId('sales-listings')).toContainText(title);
  await expect(page.getByTestId('sales-tip')).toHaveText(t('sales.tips.PHOTOS'));
  // Seviye yolu: satışı olmayan satıcıda ilk basamağa kalan.
  await expect(page.getByTestId('level-path').getByRole('listitem')).toHaveCount(4);
  await expect(page.getByTestId('level-next')).toContainText('Bronz satıcı');
  await page.getByTestId('sales-days-7').click();
  await expect(page.getByTestId('sales-days-7')).toHaveAttribute('aria-current', 'page');
});

test('BG: е-пин без снимки; публикуване след потвърждение на телефона', async ({ page }) => {
  test.setTimeout(120_000);
  const t = messages('bg');
  await registerAndLogin(page, WEB.BG, 'bg', {
    email: uniqueEmail('e2e-ilan-bg'),
    password: PASSWORD,
    displayName: 'Мария',
  });

  // Kategori: ağaçta gezinme.
  await page.getByTestId('nav-post-listing').click();
  await page
    .getByTestId('category-level')
    .getByRole('button', { name: 'Игри и дигитални продукти' })
    .click();
  await page.getByTestId('category-level').getByRole('button', { name: 'Е-пин кодове' }).click();

  const title = `Valorant е-пин код ${randomDigits(4)}`;
  await page.getByLabel(t('wizard.details.titleLabel'), { exact: true }).fill(title);
  await page
    .getByLabel(t('wizard.details.descriptionLabel'), { exact: true })
    .fill('Моментална доставка на кода след плащане през платформата.');
  await page
    .getByLabel('Доставка', { exact: true })
    .selectOption({ label: 'Моментална автоматична доставка' });
  await page.getByLabel('Игра / платформа', { exact: true }).selectOption({ label: 'Valorant' });
  await page.getByLabel('Пакет / стойност', { exact: true }).fill('1000 VP');
  await page.getByTestId('step-next').click();

  // Dijital üründe fotoğraf zorunlu değil, konum adımı yok.
  await expect(page).toHaveURL(/step=photos/);
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=price/);
  await page.getByLabel(t('wizard.price.label'), { exact: true }).fill('12,50');
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=delivery/);
  await page.getByTestId('step-next').click();

  // Telefon doğrulanmadan yayın yok.
  await expect(page).toHaveURL(/step=preview/);
  await expect(page.getByTestId('preview-price')).toContainText('12,50');
  await expect(page.getByTestId('publish-needs-phone')).toBeVisible();
  await expect(page.getByTestId('publish')).toBeDisabled();
  await page.getByRole('link', { name: t('wizard.publish.verifyPhone') }).click();
  const subscriber = `88${randomDigits(7)}`;
  await verifyPhone(page, 'bg', `0${subscriber}`, `+359${subscriber}`);

  // Taslak İlanlarım'da; yayın önizlemeden.
  await accountNav(page, 'bg', 'listings').click();
  const row = page.getByTestId('my-listings').locator('li').first();
  await expect(row).toHaveAttribute('data-status', 'DRAFT');
  await row.getByRole('link', { name: t('myListings.actions.publish') }).click();
  await page.getByTestId('publish').click();
  await expect(page.getByTestId('published-notice')).toBeVisible();
  await expect(row.getByTestId('my-listing-title')).toHaveText(title);
  await expect(row).toHaveAttribute('data-status', 'ACTIVE');
});

test('TR: otomobil ilanı (marka → seri → model, yıl, km, güç) yayında ve sayfada', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const t = messages('tr');
  const tListing = messages('tr', 'listing');
  await registerAndLogin(page, WEB.TR, 'tr', {
    email: uniqueEmail('e2e-arac-tr'),
    password: PASSWORD,
    displayName: 'Murat',
  });
  const subscriber = `535${randomDigits(7)}`;
  await verifyPhone(page, 'tr', `0${subscriber}`, `+90${subscriber}`);

  await page.getByTestId('nav-post-listing').click();
  const levels = page.getByTestId('category-level');
  await levels.getByRole('button', { name: 'Vasıta', exact: true }).click();
  await levels.getByRole('button', { name: 'Otomobil', exact: true }).click();
  await expect(page.getByTestId('chosen-category')).toContainText('Vasıta › Otomobil');

  const title = `Sahibinden temiz Renault Clio ${randomDigits(4)}`;
  await page.getByLabel(t('wizard.details.titleLabel'), { exact: true }).fill(title);
  await page
    .getByLabel(t('wizard.details.descriptionLabel'), { exact: true })
    .fill('Bakımları yetkili serviste yapıldı, değişen parça yok. Takas düşünmüyorum.');

  // Marka → seri → model (giydirme b3): alttaki liste üstteki seçilince gelir.
  const series = page.getByLabel('Seri', { exact: true });
  const optional = (name: string) => t('wizard.details.optional').replace('{name}', name);
  const model = page.getByLabel(optional('Model'), { exact: true });
  await expect(series).toBeDisabled();
  await page.getByLabel('Marka', { exact: true }).selectOption({ label: 'Renault' });
  await expect(series.locator('option', { hasText: /^Clio$/ })).toHaveCount(1);
  await expect(series.locator('option', { hasText: /^Golf$/ })).toHaveCount(0);
  await expect(model).toBeDisabled();
  await series.selectOption({ label: 'Clio' });
  await model.selectOption({ label: '1.5 dCi' });
  // Marka değişince altındaki seçimler düşer; liste gelmezse söylenir ve yeniden denenir.
  await page.route('**/ilan-ver**', (route) =>
    route.request().method() === 'POST' ? route.abort() : route.fallback(),
  );
  await page.getByLabel('Marka', { exact: true }).selectOption({ label: 'BMW' });
  await expect(series).toHaveValue('');
  await expect(page.getByTestId('attr-series-retry')).toBeVisible();
  await page.unroute('**/ilan-ver**');
  await page.getByTestId('attr-series-retry').click();
  await expect(series.locator('option', { hasText: /^3 Serisi$/ })).toHaveCount(1);
  await page.getByLabel('Marka', { exact: true }).selectOption({ label: 'Renault' });
  await series.selectOption({ label: 'Clio' });
  await model.selectOption({ label: '1.5 dCi' });
  await page.getByLabel(optional('Motor gücü'), { exact: true }).fill('115');
  await page.getByLabel(optional('Motor hacmi'), { exact: true }).fill('1.461');

  // Yıl aralık dışı: istemci uyarır.
  await page.getByLabel('Yıl', { exact: true }).fill('1900');
  await page.getByLabel('Kilometre', { exact: true }).fill('84.500');
  await page.getByLabel('Yakıt', { exact: true }).selectOption({ label: 'Dizel' });
  await page.getByLabel('Vites', { exact: true }).selectOption({ label: 'Manuel' });
  await page.getByTestId('step-next').click();
  await expect(page).not.toHaveURL(/step=photos/);
  await page.getByLabel('Yıl', { exact: true }).fill('2019');
  await page.getByTestId('step-next').click();

  await expect(page).toHaveURL(/step=photos/);
  await page
    .getByTestId('photo-input')
    .setInputFiles({ name: 'clio.png', mimeType: 'image/png', buffer: blockPng() });
  await expect(page.getByTestId('photo-item')).toHaveAttribute('data-status', 'READY', {
    timeout: 30_000,
  });
  await page.getByTestId('step-next').click();

  await expect(page).toHaveURL(/step=price/);
  await page.getByLabel(t('wizard.price.label'), { exact: true }).fill('925.000');
  await page.getByTestId('step-next').click();

  await expect(page).toHaveURL(/step=location/);
  await page.getByLabel(t('wizard.location.levels.TR.1'), { exact: true }).selectOption({
    label: 'İstanbul',
  });
  const district = page.getByLabel(t('wizard.location.levels.TR.2'), { exact: true });
  await expect(district.locator('option', { hasText: 'Kadıköy' })).toHaveCount(1);
  await district.selectOption({ label: 'Kadıköy' });
  await page.getByTestId('step-next').click();

  await expect(page).toHaveURL(/step=delivery/);
  await page.getByLabel(tListing('delivery.PICKUP'), { exact: true }).check();
  await page.getByTestId('step-next').click();

  await expect(page).toHaveURL(/step=preview/);
  await expect(page.getByTestId('preview-price')).toContainText('925.000');
  await page.getByTestId('publish').click();
  await expect(page.getByTestId('published-notice')).toHaveText(t('myListings.published.active'));

  // İlan sayfası: araç alanları seçenek etiketleriyle görünür.
  await page.getByTestId('my-listings').getByRole('link', { name: title }).click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  for (const value of ['Renault', 'Clio', '1.5 dCi', 'Dizel', 'Manuel', '2019']) {
    await expect(page.getByText(value, { exact: true }).first()).toBeVisible();
  }

  // Kategori sayfası (Faz 3c): kökte adres, süzgeçler, tek marka ve seri yolda.
  await page
    .getByRole('navigation', { name: t('listingPage.breadcrumb') })
    .getByRole('link', { name: 'Otomobil' })
    .click();
  await expect(page).toHaveURL(`${WEB.TR}/tr/vasita/otomobil`);
  const card = () => page.getByTestId('search-results').getByText(title);
  await untilIndexed(page, card);
  const filters = page.getByTestId('search-filters');
  // Marka ve seri asıl ağaçtan seçilir; paneldeki çoklu seçim kapalı gelir (giydirme b3).
  const several = (name: string) =>
    filters.getByText(t('search.tree.several').replace('{name}', name), { exact: true });
  await several('Marka').click();
  await filters
    .getByTestId('facet-marka')
    .getByLabel(/^Renault/)
    .check();
  await filters.getByLabel(`Kilometre (km): ${t('search.max')}`, { exact: true }).fill('100.000');
  await filters.getByRole('button', { name: t('search.apply') }).click();
  await expect(page).toHaveURL(`${WEB.TR}/tr/vasita/otomobil/renault?kilometre_max=100000`);
  await expect(page.getByTestId('category-title')).toHaveText('Renault');
  await expect(card()).toBeVisible();
  await several('Seri').click();
  await filters.getByTestId('facet-seri').getByLabel(/^Clio/).check();
  await filters.getByRole('button', { name: t('search.apply') }).click();
  await expect(page).toHaveURL(`${WEB.TR}/tr/vasita/otomobil/renault/clio?kilometre_max=100000`);
  await expect(page).toHaveTitle(/^Renault Clio – Otomobil/);
  await expect(card()).toBeVisible();
  await page.getByTestId('view-list').click();
  await expect(page).toHaveURL(/view=list/);
  await expect(card()).toBeVisible();

  // Başlıktaki arama: yer adları süzgece çevrilir, kalan kelimeler aranır.
  const digits = title.split(' ').at(-1)!;
  const search = page.getByTestId('header-search');
  await search.getByRole('combobox').fill(`istanbul kadıköy clio ${digits}`);
  await search.locator('button[type=submit]').click();
  await expect(page).toHaveURL(/\/tr\/arama\?q=/);
  await expect(page.getByTestId('search-interpreted')).toContainText('Kadıköy, İstanbul');
  await expect(card()).toBeVisible();
  await expect(page.getByTestId('search-total')).toHaveText('1 ilan');
  // Sonuçlar otomobilde toplanır: özellikleri kategori seçmeden süzülür, arama orada sürer.
  await expect(filters.getByTestId('focus-title')).toContainText('Otomobil');
  await filters
    .getByTestId('facet-marka')
    .getByLabel(/^Renault/)
    .check();
  await filters.getByRole('button', { name: t('search.apply') }).click();
  await expect(page).toHaveURL(/\/tr\/vasita\/otomobil\/renault\?q=/);
  await expect(card()).toBeVisible();
});
