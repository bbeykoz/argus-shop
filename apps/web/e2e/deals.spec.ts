import { expect, test } from '@playwright/test';
import { messages, WEB } from './support';

/** Rakip farkı 3 (ADR-0131): haftanın fırsatları sayfası, sekmeler ve dil karşılığı. */
test('TR: alt bilgiden fırsatlara gidilir; boş bölüm açıkça söylenir', async ({ page }) => {
  const t = messages('tr');
  await page.goto(`${WEB.TR}/tr`);
  await page
    .getByRole('contentinfo')
    .getByRole('link', { name: t('deals.title') })
    .click();
  await expect(page).toHaveURL(/\/tr\/haftanin-firsatlari$/);
  await expect(page.getByTestId('deals-title')).toHaveText(t('deals.title'));
  await expect(page.getByRole('heading', { name: t('deals.howTitle') })).toBeVisible();

  // Yeni açılan ilanın fiyat geçmişi yoktur: ya hiç fırsat yok ya da her kartta yüzde yazar.
  const cards = page.getByTestId('deal-card');
  const count = await cards.count();
  if (count === 0) await expect(page.getByTestId('deals-empty')).toBeVisible();
  else await expect(page.getByTestId('deal-percent')).toHaveCount(count);

  // Adresten açılan sekme ilan olmasa da seçili görünür.
  await page.goto(`${WEB.TR}/tr/haftanin-firsatlari?world=games`);
  await expect(page.getByTestId('deals-tabs').locator('[data-world="games"]')).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('BG: fırsatlar Bulgarca adresinde açılır', async ({ page }) => {
  const t = messages('bg');
  const response = await page.goto(`${WEB.BG}/bg/oferti-na-sedmitsata`);
  expect(response?.status()).toBe(200);
  await expect(page.getByTestId('deals-title')).toHaveText(t('deals.title'));
});
