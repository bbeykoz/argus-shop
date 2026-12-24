import { expect, test, type Page } from '@playwright/test';
import {
  blockPng,
  messages,
  PASSWORD,
  randomDigits,
  registerAndLogin,
  uniqueEmail,
  untilIndexed,
  verifyPhone,
  WEB,
} from './support';

/** Otomobil ilanı: Renault Clio, verilen km; fotoğraflı, İstanbul Kadıköy. */
async function publishCar(page: Page, title: string, km: string) {
  const t = messages('tr');
  const tListing = messages('tr', 'listing');
  await page.getByTestId('nav-post-listing').click();
  const levels = page.getByTestId('category-level');
  await levels.getByRole('button', { name: 'Vasıta', exact: true }).click();
  await levels.getByRole('button', { name: 'Otomobil', exact: true }).click();
  await page.getByLabel(t('wizard.details.titleLabel'), { exact: true }).fill(title);
  await page
    .getByLabel(t('wizard.details.descriptionLabel'), { exact: true })
    .fill('Bakımları yetkili serviste yapıldı, değişen parça yok. Takas düşünmüyorum.');
  await page.getByLabel('Marka', { exact: true }).selectOption({ label: 'Renault' });
  await page.getByLabel('Model', { exact: true }).selectOption({ label: 'Clio' });
  await page.getByLabel('Yıl', { exact: true }).fill('2019');
  await page.getByLabel('Kilometre', { exact: true }).fill(km);
  await page.getByLabel('Yakıt', { exact: true }).selectOption({ label: 'Dizel' });
  await page.getByLabel('Vites', { exact: true }).selectOption({ label: 'Manuel' });
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=photos/);
  await page
    .getByTestId('photo-input')
    .setInputFiles({ name: 'clio.png', mimeType: 'image/png', buffer: blockPng() });
  await expect(page.getByTestId('photo-item')).toHaveAttribute('data-status', 'READY', {
    timeout: 30_000,
  });
  await page.getByTestId('step-next').click();
  await page.getByLabel(t('wizard.price.label'), { exact: true }).fill('925.000');
  await page.getByTestId('step-next').click();
  await page.getByLabel(t('wizard.location.levels.TR.1'), { exact: true }).selectOption({
    label: 'İstanbul',
  });
  const district = page.getByLabel(t('wizard.location.levels.TR.2'), { exact: true });
  await expect(district.locator('option', { hasText: 'Kadıköy' })).toHaveCount(1);
  await district.selectOption({ label: 'Kadıköy' });
  await page.getByTestId('step-next').click();
  await page.getByLabel(tListing('delivery.PICKUP'), { exact: true }).check();
  await page.getByTestId('step-next').click();
  await page.getByTestId('publish').click();
  await expect(page.getByTestId('published-notice')).toBeVisible();
}

/** Karşılaştırma listesinde önceden duran ilan (tarayıcı deposu). */
const stored = (id: string, km: number) => ({
  id,
  slug: `kayitli-${id.slice(0, 4)}`,
  title: `Kayıtlı ilan ${id.slice(0, 4)}`,
  price: { amountMinor: 80_000_000, currency: 'TRY' },
  cover: null,
  place: ['Rize'],
  summary: { brand: 'Fiat', km },
  columns: [
    { key: 'brand', name: 'Marka', unit: null, better: null },
    { key: 'km', name: 'Kilometre', unit: 'km', better: 'lower' },
  ],
});

test('TR: otomobil kategorisi tablo, sık ızgara ve karşılaştırma', async ({ page }) => {
  test.setTimeout(150_000);
  const t = messages('tr');
  await registerAndLogin(page, WEB.TR, 'tr', {
    email: uniqueEmail('e2e-tablo-tr'),
    password: PASSWORD,
    displayName: 'Kerem',
  });
  const subscriber = `536${randomDigits(7)}`;
  await verifyPhone(page, 'tr', `0${subscriber}`, `+90${subscriber}`);
  const digits = randomDigits(6);
  const title = `Tablo testi Clio ${digits}`;
  await publishCar(page, title, '84.500');

  // Varsayılan tablo: kategoriye göre sütunlar, satırda km değeri ve birimi.
  await page.goto(`${WEB.TR}/tr/vasita/otomobil?q=${digits}`);
  const row = () => page.getByTestId('listing-row').filter({ hasText: title });
  await untilIndexed(page, () => page.getByTestId('search-results').getByText(title));
  await expect(page.getByTestId('view-table')).toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('columnheader', { name: 'Kilometre' })).toBeVisible();
  await expect(row().locator('[data-column="km"]')).toHaveText('84.500 km');
  await expect(row().locator('[data-column="brand"]')).toHaveText('Renault');
  // Geniş tablo sayfayı yatay kaydırmaz; görünüm seçici görünür kalır.
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);
  await expect(page.getByTestId('view-table')).toBeInViewport();

  // Satırın bağlantı dışı bir hücresine tıklama da ilana gider.
  await row().locator('[data-column="km"]').click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await page.goBack();

  // Fareyle satırın üzerine gelince fotoğraf önizlemesi.
  await row().hover();
  await expect(page.getByTestId('row-preview')).toBeVisible();

  // Sık vitrin ızgarası: fiyat şeridi (hareket azaltılmış: sürekli görünür).
  await page.getByTestId('view-gallery').click();
  await expect(page).toHaveURL(/view=gallery/);
  const card = page.getByTestId('listing-card').filter({ hasText: title });
  await expect(card).toBeVisible();
  await expect(card.getByTestId('dense-reveal')).toContainText('925.000');

  // Karşılaştırma: biri depoda duran iki ilan; tabloda iki ilan sütunu, km'de en iyi rozeti.
  await page.evaluate(
    (items) => localStorage.setItem('argus_compare_v1_TR', JSON.stringify(items)),
    [stored('0b6c2a5e-3f1d-4c3b-9a7e-1f2d3c4b5a69', 120_000)],
  );
  await page.goto(`${WEB.TR}/tr/vasita/otomobil?q=${digits}`);
  await untilIndexed(page, () => page.getByTestId('search-results').getByText(title));
  await row().getByTestId('compare-toggle').click();
  const tray = page.getByTestId('compare-tray');
  await expect(tray).toBeVisible();
  await tray.getByTestId('compare-open').click();
  const dialog = page.getByTestId('compare-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('columnheader')).toHaveCount(2);
  const kmRow = dialog.getByRole('row').filter({ hasText: 'Kilometre' });
  await expect(kmRow.getByTestId('compare-best')).toHaveCount(1);
  await expect(kmRow.locator('[data-best="true"]')).toContainText('84.500 km');
  await dialog
    .getByRole('button', { name: t('compare.close') })
    .first()
    .click();

  // Liste doluyken (üç ilan) dördüncü eklenemez.
  await page.evaluate(
    (items) => localStorage.setItem('argus_compare_v1_TR', JSON.stringify(items)),
    [
      stored('1b6c2a5e-3f1d-4c3b-9a7e-1f2d3c4b5a69', 1),
      stored('2b6c2a5e-3f1d-4c3b-9a7e-1f2d3c4b5a69', 2),
      stored('3b6c2a5e-3f1d-4c3b-9a7e-1f2d3c4b5a69', 3),
    ],
  );
  await page.reload();
  await expect(row().getByTestId('compare-toggle').getByRole('checkbox')).toBeDisabled();
  await expect(row().getByTestId('compare-toggle')).toHaveAttribute(
    'title',
    t('compare.full').replace('{max}', '3'),
  );
});

test('TR 360 px: üç ilanlı tepsi taşmaz, dolu liste nedeni görünür', async ({ page }) => {
  const t = messages('tr');
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(`${WEB.TR}/tr/vasita/otomobil`);
  await page.evaluate(
    (items) => localStorage.setItem('argus_compare_v1_TR', JSON.stringify(items)),
    [
      stored('1b6c2a5e-3f1d-4c3b-9a7e-1f2d3c4b5a69', 1),
      stored('2b6c2a5e-3f1d-4c3b-9a7e-1f2d3c4b5a69', 2),
      stored('3b6c2a5e-3f1d-4c3b-9a7e-1f2d3c4b5a69', 3),
    ],
  );
  await page.reload();
  const tray = page.getByTestId('compare-tray');
  await expect(tray).toBeVisible();
  expect(await tray.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  const open = await tray.getByTestId('compare-open').boundingBox();
  expect(open!.x + open!.width).toBeLessThanOrEqual(360);
  await expect(page.getByTestId('compare-full')).toHaveText(
    t('compare.full').replace('{max}', '3'),
  );
});
