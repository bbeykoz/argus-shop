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

/** Rakip farkı 5 (ADR-0133): mağazası olmayan satıcı ilandan takip edilir, ilanları akışa düşer. */
test('TR: satıcıyı takip et, akışta ilanı gör, bırak', async ({ page, browser }) => {
  test.setTimeout(360_000);
  const t = messages('tr');
  const title = `Yün kazak ${randomDigits(6)}`;
  const [url, buyer] = await Promise.all([
    orderSeller(page).then(() => publishFashion(page, title, ['SHIPPING'])),
    orderBuyer(browser),
  ]);
  // Kendi ilanında takip düğmesi yok.
  await page.goto(url);
  await expect(page.getByTestId('seller-card')).toBeVisible();
  await expect(page.getByTestId('seller-card').getByTestId('follow-button')).toHaveCount(0);

  await buyer.goto(url);
  const card = buyer.getByTestId('seller-card');
  await card.getByTestId('follow-button').click();
  await expect(card.getByTestId('follow-button')).toHaveAttribute('aria-pressed', 'true');
  await expect(card.getByTestId('follow-button')).toBeEnabled();

  // Profilde takip kalıcıdır.
  await card.getByRole('link', { name: 'Ayşe' }).first().click();
  await expect(buyer.getByTestId('public-name')).toHaveText('Ayşe');
  await expect(buyer.getByTestId('follow-button')).toHaveAttribute('aria-pressed', 'true');

  await buyer.goto(`${WEB.TR}/tr/hesabim`);
  await accountNav(buyer, 'tr', 'followedStores').click();
  await expect(
    buyer.getByRole('heading', { name: t('storefront.followed.title'), exact: true }),
  ).toBeVisible();
  await expect(buyer.getByTestId('followed-stores')).toContainText('Ayşe');
  await expect(buyer.getByTestId('followed-listings')).toContainText(title);
  await buyer.getByTestId('followed-stores').getByTestId('follow-button').click();
  await expect(buyer.getByTestId('followed-stores').getByTestId('follow-button')).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expect(buyer.getByTestId('followed-stores').getByTestId('follow-button')).toBeEnabled();
  await buyer.reload();
  await expect(buyer.getByTestId('no-followed-stores')).toBeVisible();

  const guest = await (await browser.newContext()).newPage();
  await guest.goto(url);
  await expect(guest.getByTestId('seller-card').getByTestId('follow-login')).toBeVisible();
});
