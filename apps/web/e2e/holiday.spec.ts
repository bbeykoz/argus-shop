import { expect, test } from '@playwright/test';
import { messages, orderBuyer, orderSeller, publishFashion, randomDigits, WEB } from './support';

/** Tatil modu (ADR-0136): satıcı ara verir, alıcı satın alamaz ama dönüş gününü görür. */
test('TR: tatili başlat, ilanda notu gör, bitir', async ({ page, browser }) => {
  test.setTimeout(360_000);
  const t = messages('tr');
  const title = `Yün atkı ${randomDigits(6)}`;
  const [url, buyer] = await Promise.all([
    orderSeller(page).then(() => publishFashion(page, title, ['SHIPPING'])),
    orderBuyer(browser),
  ]);
  await buyer.goto(url);
  await expect(buyer.getByTestId('safe-pay')).toBeVisible();

  await page.goto(`${WEB.TR}/tr/hesabim/ilanlar`);
  await page.getByTestId('holiday-panel').locator('summary').click();
  await page.getByTestId('holiday-preset-7').click();
  await page.getByTestId('holiday-start').click();
  await expect(page.getByTestId('holiday-active')).toContainText(t('holiday.activeTitle'));

  await buyer.reload();
  await expect(buyer.getByTestId('seller-away')).toContainText(t('holiday.away'));
  await expect(buyer.getByTestId('safe-pay')).toHaveCount(0);
  await expect(buyer.getByTestId('safe-pay-unavailable')).toHaveCount(0);

  await page.getByTestId('holiday-stop').click();
  await expect(page.getByTestId('holiday-panel')).toBeVisible();
  await buyer.reload();
  await expect(buyer.getByTestId('safe-pay')).toBeVisible();
  await expect(buyer.getByTestId('seller-away')).toHaveCount(0);
});
