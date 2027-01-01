import { expect, test } from '@playwright/test';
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

test('TR: otomobil ilanı şema, donanım, sekmeler, çipler ve fiyat geçmişi', async ({ page }) => {
  test.setTimeout(180_000);
  const t = messages('tr');
  const tListing = messages('tr', 'listing');
  await registerAndLogin(page, WEB.TR, 'tr', {
    email: uniqueEmail('e2e-detay-tr'),
    password: PASSWORD,
    displayName: 'Selin',
  });
  const subscriber = `537${randomDigits(7)}`;
  await verifyPhone(page, 'tr', `0${subscriber}`, `+90${subscriber}`);
  const digits = randomDigits(6);
  const title = `Detay testi Clio ${digits}`;

  // Sihirbaz: kaputa iki tıklama (lokal boyalı), tavana bir tıklama (orijinal); iki donanım.
  await page.getByTestId('nav-post-listing').click();
  const levels = page.getByTestId('category-level');
  await levels.getByRole('button', { name: 'Vasıta', exact: true }).click();
  await levels.getByRole('button', { name: 'Otomobil', exact: true }).click();
  await page.getByLabel(t('wizard.details.titleLabel'), { exact: true }).fill(title);
  await page
    .getByLabel(t('wizard.details.descriptionLabel'), { exact: true })
    .fill('Kaput lokal boyalı, tavan orijinal. Bakımları yetkili serviste yapıldı.');
  await page.getByLabel('Marka', { exact: true }).selectOption({ label: 'Renault' });
  await page.getByLabel('Seri', { exact: true }).selectOption({ label: 'Clio' });
  await page.getByLabel('Yıl', { exact: true }).fill('2019');
  await page.getByLabel('Kilometre', { exact: true }).fill('84.500');
  await page.getByLabel('Yakıt', { exact: true }).selectOption({ label: 'Dizel' });
  await page.getByLabel('Vites', { exact: true }).selectOption({ label: 'Manuel' });
  await page.getByRole('checkbox', { name: 'ABS', exact: true }).check();
  await page.getByRole('checkbox', { name: 'Navigasyon', exact: true }).check();
  const input = page.getByTestId('body-input');
  const hood = input.locator('[data-part="hood"]');
  await hood.click();
  await hood.click();
  await expect(hood).toHaveAttribute('data-state', 'localPaint');
  // Klavye: tavan Enter ile işaretlenir.
  await input.locator('[data-part="roof"]').focus();
  await page.keyboard.press('Enter');
  await expect(input.locator('[data-part="roof"]')).toHaveAttribute('data-state', 'original');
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
  await page.getByTestId('my-listings').getByRole('link', { name: title }).click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  const url = page.url();

  // Değişiklik yokken fiyat geçmişi düğmesi yok; fiyat düşünce iki noktalı geçmiş.
  await expect(page.getByTestId('price-history-open')).toHaveCount(0);
  const edit = await page.getByTestId('owner-edit').getAttribute('href');
  await page.goto(`${WEB.TR}${edit}?step=price`);
  await page.getByLabel(t('wizard.price.label'), { exact: true }).fill('899.000');
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=location/);
  await page.goto(url);

  // Üç sütun (1280 px): galeri | fiyat ve bilgiler | eylemler, aynı satırda soldan sağa.
  await expect(page.getByTestId('classified-detail')).toBeVisible();
  const info = (await page.getByTestId('info-table').boundingBox())!;
  const actions = (await page.getByTestId('listing-actions').boundingBox())!;
  const gallery = (await page
    .getByTestId('classified-detail')
    .locator('img')
    .first()
    .boundingBox())!;
  expect(gallery.x).toBeLessThan(info.x);
  expect(info.x + info.width).toBeLessThanOrEqual(actions.x);
  await expect(page.getByTestId('preview-price')).toContainText('899.000');
  await expect(page.getByTestId('detail-place')).toContainText('Kadıköy');
  await expect(page.getByTestId('info-table').locator('[data-info="km"]')).toContainText('84.500');
  // Parça ve donanım alanları bilgi tablosunda değil.
  await expect(page.getByTestId('info-table').locator('[data-info="bodyHood"]')).toHaveCount(0);
  await expect(page.getByTestId('info-table').locator('[data-info="equipment"]')).toHaveCount(0);

  // Kredi hesaplama (ADR-0118): 899.000 ₺ araçta kredi en çok %70; oran 0 iken taksit = kredi / vade.
  await page.getByTestId('loan-open').click();
  const loan = page.getByTestId('loan');
  await expect(loan).toBeVisible();
  await expect(loan.getByTestId('loan-down')).toHaveAttribute('min', '30');
  await expect(loan.getByRole('radio', { checked: true })).toHaveAccessibleName('24 ay');
  await loan.getByTestId('loan-rate').fill('0');
  await expect(loan.getByTestId('loan-monthly')).toContainText('26.221');
  await loan.getByText('12 ay', { exact: true }).click();
  await expect(loan.getByTestId('loan-monthly')).toContainText('52.442');
  await loan.getByTestId('loan-rate').fill('abc');
  await expect(loan.getByText(t('detail.loan.rateInvalid'))).toBeVisible();
  await loan.getByRole('button', { name: t('detail.loan.close') }).click();
  await expect(loan).toBeHidden();

  // Aylık masraf (ADR-0147): yıllık km artınca toplam artar, kasko kalkınca satırı gider.
  await page.getByTestId('running-cost-open').click();
  const cost = page.getByTestId('running-cost');
  const total = cost.getByTestId('running-cost-total');
  const before = (await total.textContent())!;
  await cost.getByTestId('running-cost-km').fill('30000');
  await expect(total).not.toHaveText(before);
  const rows = cost.getByTestId('running-cost-rows').getByRole('listitem');
  const count = await rows.count();
  await cost.getByTestId('running-cost-casco').click();
  await expect(rows).not.toHaveCount(count);
  await cost.getByRole('button', { name: t('detail.runningCost.close') }).click();
  await expect(cost).toBeHidden();

  await page.getByTestId('price-history-open').click();
  const history = page.getByTestId('price-history');
  await expect(history).toBeVisible();
  await expect(history.getByTestId('price-history-table').locator('tbody tr')).toHaveCount(2);
  await expect(history.getByTestId('price-history-table')).toContainText('925.000');
  await expect(history.getByTestId('price-history-table')).toContainText('▼');
  await history.getByRole('button', { name: t('detail.priceHistory.close') }).click();
  await expect(history).toBeHidden();

  // Sekmeler: açıklama açık; ok tuşu konuma geçer; teknik özelliklerde ızgara ve şema.
  await expect(page.getByTestId('detail-description')).toBeVisible();
  await page.getByTestId('tab-description').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('tab-location')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('detail-description')).toBeHidden();
  await page.getByTestId('tab-specs').click();
  const specs = page.getByTestId('panel-specs');
  await expect(specs.getByTestId('equipment-grid').locator('[data-selected="true"]')).toHaveCount(
    2,
  );
  const diagram = specs.getByTestId('body-diagram');
  await expect(diagram.locator('[data-part="hood"]')).toHaveAttribute('data-state', 'localPaint');
  await expect(diagram.locator('[data-part="roof"]')).toHaveAttribute('data-state', 'original');
  await expect(diagram.locator('[data-part="trunk"]')).toHaveAttribute('data-state', 'unknown');

  // Sabit özet çubuğu: fiyat bloğu ekrandan çıkınca görünür.
  const sticky = page.getByTestId('sticky-summary');
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(sticky).toHaveAttribute('data-shown', 'false');
  await expect(sticky).toHaveAttribute('aria-hidden', 'true');
  await page.mouse.wheel(0, 2_000);
  await expect(sticky).toHaveAttribute('data-shown', 'true');
  await expect(sticky).toContainText('899.000');
  await expect(sticky).toContainText('Selin');

  // Yazdırma: bütün sekme panelleri basılır; sabit çubuk ve eylem kartı basılmaz.
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByTestId('detail-description')).toBeVisible();
  await expect(page.getByTestId('panel-specs')).toBeVisible();
  await expect(sticky).toBeHidden();
  await expect(page.getByTestId('listing-actions')).toBeHidden();
  await page.emulateMedia({ media: 'screen' });

  // Liste çipleri: "Değişensiz" ilanı gösterir, "Boyasız" göstermez (kaput lokal boyalı).
  await page.goto(`${WEB.TR}/tr/vasita/otomobil?q=${digits}&norep=1`);
  await untilIndexed(page, () => page.getByTestId('search-results').getByText(title));
  await expect(page.getByTestId('chip-norep')).toBeChecked();
  await page.goto(`${WEB.TR}/tr/vasita/otomobil?q=${digits}&nopaint=1`);
  await expect(page.getByTestId('chip-nopaint')).toBeChecked();
  await expect(page.getByTestId('search-results').getByText(title)).toHaveCount(0);
});
