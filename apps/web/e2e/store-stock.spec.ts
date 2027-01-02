import { expect, test, type Page } from '@playwright/test';
import {
  API,
  accountNav,
  blockPng,
  messages,
  orderBuyer,
  randomDigits,
  storeWithProduct,
  untilIndexed,
  WEB,
} from './support';

/**
 * Giydirme d3 (ADR-0101): mağaza ürününe stok girer; iki alıcı aynı ürünü alır, kalan adet
 * azalır, stok bitince ürün "Tükendi" olur. Satış adedi mağaza kartında ve "Çok satanlar"
 * sıralamasında görünür.
 */

const t = messages('tr');

async function buy(buyer: Page, url: string, quantity: number): Promise<void> {
  await buyer.goto(url);
  await buyer.getByTestId('safe-pay').click();
  // Tek adet kaldıysa seçilecek adet yoktur.
  if (quantity > 1) await buyer.getByTestId('checkout-quantity').fill(String(quantity));
  else await expect(buyer.getByTestId('checkout-quantity')).toHaveCount(0);
  await buyer.getByLabel(t('orders.checkout.fullName'), { exact: true }).fill('Mehmet Demir');
  await buyer.getByLabel(t('orders.checkout.phone'), { exact: true }).fill('0533 123 45 67');
  await buyer.getByTestId('address-region').selectOption({ label: 'İstanbul' });
  await expect(
    buyer.getByTestId('address-place').locator('option', { hasText: 'Kadıköy' }),
  ).toHaveCount(1);
  await buyer.getByTestId('address-place').selectOption({ label: 'Kadıköy' });
  await buyer.getByLabel(t('orders.checkout.line'), { exact: true }).fill('Bahariye Cad. No: 5');
  // Ürün bedeli adetle çarpılır (1.250,50 TL), kargo tek kolidir.
  const items = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2 }).format(
    1250.5 * quantity,
  );
  await expect(buyer.getByTestId('checkout-summary')).toContainText(items);
  await buyer.getByTestId('checkout-submit').click();
  await buyer.getByTestId('dev-pay-success').click();
  await expect(buyer.getByTestId('order-status')).toHaveText(t('orders.status.PAID'));
}

test('TR: satıcı beden stoğu girer; alıcı bedeni seçmeden alamaz ve sepete seçerek ekler', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const suffix = randomDigits(6);
  const { owner, url } = await storeWithProduct(
    browser,
    `Beden Butik ${suffix}`,
    `Bedenli tişört ${suffix}`,
  );
  await owner.goto(`${WEB.TR}/tr/hesabim/ilanlar`);
  await owner.getByTestId('listing-stock-link').first().click();
  await owner.getByTestId('variant-pick-size-s').click();
  await owner.getByTestId('variant-pick-size-l').click();
  // Kategorideki sıraya göre: ilanın M bedeni işaretlenmedi, satılmaz.
  await owner.getByTestId('variant-stock-s-').fill('0');
  await owner.getByTestId('variant-stock-l-').fill('4');
  await owner.getByTestId('variant-extra-l-').fill('49,50');
  await expect(owner.getByTestId('variant-price-l-')).toContainText('1.300');
  await owner.getByTestId('variant-save').click();
  await expect(owner.getByTestId('variant-message')).toHaveText(t('variants.editor.saved'));
  await expect(owner.getByTestId('stock-form')).toHaveCount(0);

  const guest = await (await browser.newContext()).newPage();
  await guest.goto(url);
  await expect(guest.getByTestId('variant-size-s')).toHaveAttribute('data-in-stock', 'false');
  await guest.getByTestId('safe-pay').click();
  await expect(guest.getByTestId('variant-status')).toContainText('Beden');
  // Pahalı beden farkıyla görünür ve seçilince fiyat değişir (ADR-0152).
  await expect(guest.getByTestId('variant-extra-l')).toContainText('49,50');
  await guest.getByTestId('variant-size-l').click();
  await expect(guest.getByTestId('preview-price')).toContainText('1.300');
  await expect(guest.getByTestId('variant-status')).toContainText('4');
  await guest.getByTestId('add-to-cart').click();
  await expect(guest.getByTestId('add-to-cart-go')).toBeVisible();
  await expect(guest.getByTestId('nav-cart-count')).toHaveText('1');
  await guest.goto(`${WEB.TR}/tr/sepet`);
  await expect(guest.getByRole('main')).toContainText('L');
  await expect(guest.getByRole('main')).toContainText('1.300');
});

test('TR: mağaza üç adet satar; stok azalır, biter ve ürün çok satanlara girer', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const suffix = randomDigits(6);
  const name = `Mavi Butik ${suffix}`;
  const title = `Pamuklu tişört ${suffix}`;
  const [{ owner, url }, first, second] = await Promise.all([
    storeWithProduct(browser, name, title),
    orderBuyer(browser),
    orderBuyer(browser),
  ]);

  // Satıcı stoğu İlanlarım'dan girer.
  await owner.goto(`${WEB.TR}/tr/hesabim`);
  await accountNav(owner, 'tr', 'listings').click();
  await owner.getByTestId('listing-stock-link').first().click();
  await owner.getByTestId('stock-input').fill('3');
  await owner.getByTestId('stock-submit').click();
  await expect(owner.getByTestId('stock-form')).toContainText(t('digital.stock.saved'));

  await first.goto(url);
  await expect(first.getByTestId('listing-stock')).toHaveAttribute('data-left', '3');
  await buy(first, url, 2);

  // İlan yayında kalır; ikinci alıcı kalan tek adedi alır.
  await second.goto(url);
  await expect(second.getByTestId('listing-stock')).toHaveAttribute('data-left', '1');
  await buy(second, url, 1);

  const guest = await (await browser.newContext()).newPage();
  await guest.goto(url);
  await expect(guest.getByTestId('listing-stock')).toHaveText(t('storefront.stock.soldOut'));
  await expect(guest.getByTestId('safe-pay')).toHaveCount(0);
  await expect(guest.getByTestId('add-to-cart')).toHaveCount(0);

  await guest.goto(`${WEB.TR}/tr/arama?store=1&sort=bestselling&q=${encodeURIComponent(title)}`);
  await untilIndexed(guest, () => guest.getByTestId('store-card-sold').getByText('3'));
  const card = guest.getByRole('article').filter({ hasText: title });
  await expect(card.getByTestId('store-card-stock')).toHaveText(t('storefront.stock.soldOut'));

  // Fiyatı düşenler çipi: indirimi olmayan ürün orada değildir.
  await guest.getByTestId('store-chip-priceDrop').click();
  await expect(guest).toHaveURL(/[?&]drop=1/);
  await expect(guest.getByTestId('no-results')).toBeVisible();
});

test('TR: mağaza dosyayla ürün yükler; hatalı satır görünür, fotoğraf kodla eşleşir, yayınlanır', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const suffix = randomDigits(6);
  const { owner } = await storeWithProduct(
    browser,
    `Toplu Butik ${suffix}`,
    `Elle girilen tişört ${suffix}`,
  );
  await owner.goto(`${WEB.TR}/tr/hesabim/ilanlar`);
  await owner.getByTestId('bulk-upload-link').click();
  await owner.getByLabel(t('wizard.category.search'), { exact: true }).fill('tişört');
  await owner.getByTestId('bulk-category-results').getByRole('button').first().click();
  const download = owner.waitForEvent('download');
  await owner.getByTestId('bulk-template').click();
  expect((await download).suggestedFilename()).toMatch(/^argus-.+\.xlsx$/);

  await expect(owner.getByTestId('bulk-file')).toBeDisabled();
  await owner.getByTestId('bulk-place-1').selectOption({ label: 'İstanbul' });
  await expect(
    owner.getByTestId('bulk-place-2').locator('option', { hasText: 'Kadıköy' }),
  ).toHaveCount(1);
  await owner.getByTestId('bulk-place-2').selectOption({ label: 'Kadıköy' });

  const text = 'Yüzde yüz pamuk, günlük kullanım için.';
  const good = `Dosyadan gelen tişört ${suffix}`;
  const rows = [
    'Ürün kodu;Ürün adı;Açıklama;Fiyat;Stok;Kullanım durumu;Beden',
    `K${suffix};${good};${text};249,90;3;Etiketli;S`,
    `K${suffix};;;;2;;M`,
    `H${suffix};Fiyatsız tişört ${suffix};${text};;1;Etiketli;S`,
  ];
  await owner.getByTestId('bulk-file').setInputFiles({
    name: 'urunler.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(rows.join('\n')),
  });
  await expect(owner.getByTestId('bulk-product')).toHaveCount(2);
  const faulty = owner.locator('[data-testid="bulk-product"][data-state="faulty"]');
  await expect(faulty).toContainText('Fiyat');
  await owner.getByTestId('bulk-create').click();
  await expect(owner.getByTestId('bulk-photo-product')).toHaveAttribute('data-photos', '0');

  await owner.getByTestId('bulk-photo-input').setInputFiles([
    { name: `k${suffix}-1.png`, mimeType: 'image/png', buffer: blockPng() },
    { name: 'IMG_0001.png', mimeType: 'image/png', buffer: blockPng() },
  ]);
  await expect(owner.getByTestId('bulk-photo-product')).toHaveAttribute('data-photos', '1', {
    timeout: 30_000,
  });
  await expect(owner.getByTestId('bulk-photo-problems')).toContainText('IMG_0001.png');
  await owner.getByTestId('bulk-publish-all').click();
  await expect(owner.getByTestId('bulk-published')).toBeVisible({ timeout: 60_000 });
  await owner.goto(`${WEB.TR}/tr/hesabim/ilanlar`);
  await expect(owner.getByTestId('my-listing-title').filter({ hasText: good })).toBeVisible();
});

test('TR: mağaza fiyat ve stoğu dosyayla günceller; büyük değişiklik ayrıca onaylanır', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const suffix = randomDigits(6);
  const title = `Zamlanan tişört ${suffix}`;
  const { owner, url } = await storeWithProduct(browser, `Fiyat Butik ${suffix}`, title);
  // Ürün sayfası ilan numarasını yazmaz; dosyadaki eşleşme numarayla yapılır.
  const id = /[0-9a-f-]{36}$/.exec(new URL(url).pathname)![0];
  const headers = { 'X-Argus-Market': 'TR', 'X-Argus-Locale': 'tr' };
  const listing = await owner.request.get(`${API}/v1/listings/${id}`, { headers });
  const { number } = (await listing.json()) as { number: number };

  await owner.goto(`${WEB.TR}/tr/hesabim/ilanlar`);
  await owner.getByTestId('price-sheet-link').click();
  const download = owner.waitForEvent('download');
  await owner.getByTestId('price-download').click();
  const sheet = await download;
  expect(sheet.suggestedFilename()).toBe('argus-fiyat-ve-stok.xlsx');
  // Doldurulmadan yüklenen dosya hiçbir şeyi değiştirmez.
  await owner.getByTestId('price-file').setInputFiles(await sheet.path());
  await expect(owner.getByTestId('price-nothing')).toBeVisible();

  const csv = (...rows: string[]) => ({
    name: 'fiyatlar.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(['İlan no;Yeni fiyat;Şu anki stok;Yeni stok', ...rows].join('\n')),
  });
  await owner.getByTestId('price-file').setInputFiles(csv(`${number};125;;7`, '19999999;50;;'));
  const product = owner.getByTestId('price-product').filter({ hasText: title });
  await expect(product).toHaveAttribute('data-state', 'large');
  await expect(product).toContainText('%90');
  await expect(owner.locator('[data-testid="price-product"][data-state="faulty"]')).toHaveCount(1);
  await expect(owner.getByTestId('price-apply')).toBeDisabled();
  expect(
    await owner.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);

  await owner.getByTestId('price-large').check();
  await owner.getByTestId('price-apply').click();
  await expect(owner.getByTestId('price-done')).toBeVisible();
  await expect(product).toHaveAttribute('data-state', 'applied');
  const undo = owner.waitForEvent('download');
  await owner.getByTestId('price-undo').click();
  const back = await (await undo).path();

  await owner.goto(url);
  await expect(owner.getByRole('main')).toContainText('₺125');
  // Geri alma dosyası eski fiyatı döndürür.
  await owner.goto(`${WEB.TR}/tr/hesabim/ilanlar/fiyat-ve-stok`);
  await owner.getByTestId('price-file').setInputFiles(back);
  await owner.getByTestId('price-large').check();
  await owner.getByTestId('price-apply').click();
  await expect(owner.getByTestId('price-done')).toBeVisible();
  await owner.goto(url);
  await expect(owner.getByRole('main')).toContainText('1.250,50');
});
