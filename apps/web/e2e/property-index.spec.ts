import { expect, test } from '@playwright/test';
import { messages, WEB } from './support';

/** Rakip farkı 4 (ADR-0132): emlak endeksi, ülke ve il sayfası, dil karşılığı. */
test('TR: alt bilgiden endekse, oradan ile gidilir; bilinmeyen yer 404', async ({ page }) => {
  const t = messages('tr');
  await page.goto(`${WEB.TR}/tr`);
  await page
    .getByRole('contentinfo')
    .getByRole('link', { name: t('propertyIndex.title') })
    .click();
  await expect(page).toHaveURL(/\/tr\/emlak-endeksi$/);
  await expect(page.getByTestId('index-title')).toHaveText(t('propertyIndex.title'));
  await expect(page.getByRole('heading', { name: t('propertyIndex.howTitle') })).toBeVisible();

  // Test verisinde konut ilanı az olabilir: ya fiyat yok yazar ya da sıralama doludur.
  await page.getByTestId('index-kind-rent').click();
  await expect(page.getByTestId('index-kind-rent')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('index-empty').or(page.getByTestId('index-ranking'))).toBeVisible();

  // Fiyatı bilinmeyen yerin sayfası da açılır.
  await page.goto(`${WEB.TR}/tr/emlak-endeksi/istanbul`);
  await expect(page.getByTestId('index-title')).toHaveText('İstanbul');
  await page.goto(`${WEB.TR}/tr/emlak-endeksi/istanbul/kadikoy`);
  await expect(page.getByTestId('index-title')).toHaveText('Kadıköy, İstanbul');
  await page
    .getByRole('navigation', { name: t('propertyIndex.breadcrumb') })
    .getByRole('link', { name: 'İstanbul' })
    .click();
  await expect(page).toHaveURL(/\/tr\/emlak-endeksi\/istanbul$/);

  const missing = await page.goto(`${WEB.TR}/tr/emlak-endeksi/boyle-bir-il-yok`);
  expect(missing?.status()).toBe(404);
});

test('BG: endeks Bulgarca adresinde, yer adı Kiril', async ({ page }) => {
  const t = messages('bg');
  const response = await page.goto(`${WEB.BG}/bg/indeks-na-imotite`);
  expect(response?.status()).toBe(200);
  await expect(page.getByTestId('index-title')).toHaveText(t('propertyIndex.title'));
  await page.goto(`${WEB.BG}/bg/indeks-na-imotite/plovdiv`);
  await expect(page.getByTestId('index-title')).toHaveText('Пловдив');
});
