import { expect, test } from '@playwright/test';
import {
  accountNav,
  messages,
  orderBuyer,
  orderSeller,
  publishFashion,
  randomDigits,
  WEB,
} from './support';

/** Rakip farkı 6 (ADR-0134): alıcı aradığını yazar, satıcı ilanını önerir, alıcı kapatır. */
test('TR: alım ilanı ver, öneri al, kapat', async ({ page, browser }) => {
  test.setTimeout(360_000);
  const t = messages('tr');
  const suffix = randomDigits(6);
  const listing = `Keten ceket ${suffix}`;
  const wanted = `Açık renk ceket ${suffix}`;
  const [, buyer] = await Promise.all([
    orderSeller(page).then(() => publishFashion(page, listing, ['SHIPPING'])),
    orderBuyer(browser),
  ]);

  await buyer.goto(`${WEB.TR}/tr/alim-ilanlari`);
  await expect(buyer.getByTestId('wanted-title')).toHaveText(t('buyRequests.title'));
  await buyer.getByTestId('wanted-create').click();
  await buyer.getByLabel(t('wizard.category.search'), { exact: true }).fill('kadin moda');
  await buyer.getByTestId('category-results').getByRole('button').first().click();
  await expect(buyer).toHaveURL(/\/tr\/alim-ilanlari\/yeni\?category=/);
  await buyer.getByLabel(t('buyRequests.form.name'), { exact: true }).fill(wanted);
  await buyer.getByLabel(t('buyRequests.form.budget'), { exact: true }).fill('1.500');
  // Yazdıkça satıcının göreceği kâğıt çizilir.
  await expect(buyer.getByTestId('wanted-preview')).toContainText(wanted);
  await expect(buyer.getByTestId('wanted-preview')).toContainText('1.500');
  await buyer.getByTestId('wanted-submit').click();
  await expect(buyer.getByTestId('wanted-detail-title')).toHaveText(wanted);
  await expect(buyer.getByTestId('wanted-owner')).toBeVisible();
  const url = buyer.url();

  await page.goto(url);
  const panel = page.getByTestId('wanted-seller');
  const offer = panel
    .getByRole('listitem')
    .filter({ hasText: listing })
    .getByTestId('wanted-offer');
  await offer.click();
  await expect(offer).toHaveAttribute('aria-pressed', 'true');

  await buyer.reload();
  await expect(buyer.getByTestId('wanted-offers')).toContainText(listing);
  await buyer.goto(`${WEB.TR}/tr/hesabim`);
  await accountNav(buyer, 'tr', 'buyRequests').click();
  await expect(buyer.getByTestId('my-wanted')).toContainText(wanted);
  buyer.on('dialog', (dialog) => dialog.accept());
  await buyer.getByTestId('wanted-close').click();
  await expect(buyer.getByTestId('my-wanted')).toContainText(t('buyRequests.state.CLOSED'));

  const guest = await (await browser.newContext()).newPage();
  await guest.goto(url);
  await expect(guest.getByTestId('wanted-seller')).toContainText(t('buyRequests.detail.closed'));
});

test('BG: alım ilanları Bulgarca adresinde açılır', async ({ page }) => {
  const response = await page.goto(`${WEB.BG}/bg/tarsya-da-kupya`);
  expect(response?.status()).toBe(200);
  await expect(page.getByTestId('wanted-title')).toHaveText(messages('bg')('buyRequests.title'));
});
