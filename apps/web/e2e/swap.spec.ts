import { expect, test } from '@playwright/test';
import { orderBuyer, publishCar, randomDigits } from './support';

/** Takas masası (ADR-0148): iki ilan yan yana, fark hesaplanır, teklif sohbete düşer. */
test('TR: takas masası, farkı ayarlama ve satıcının kabulü', async ({ browser }) => {
  test.setTimeout(300_000);
  const digits = randomDigits(6);
  const [seller, buyer] = await Promise.all([orderBuyer(browser), orderBuyer(browser)]);
  const theirs = `Takaslık Clio ${digits}`;
  const mine = `Verilecek Clio ${digits}`;
  await Promise.all([
    publishCar(seller, theirs, { km: '60.000', price: '900.000', swap: true }),
    publishCar(buyer, mine, { km: '90.000', price: '700.000' }),
  ]);
  await seller.getByTestId('my-listings').getByRole('link', { name: theirs }).click();
  await expect(seller.getByRole('heading', { level: 1, name: theirs })).toBeVisible();
  await expect(seller.getByTestId('swap-link')).toHaveCount(0);

  await buyer.goto(seller.url());
  await buyer.getByTestId('swap-link').click();
  await expect(buyer.getByTestId('swap-mine')).toContainText(mine);
  // İlan şeridi kendi içinde kayar, sayfayı genişletmez.
  expect(
    await buyer.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  await expect(buyer.getByTestId('swap-result')).toContainText('200.000');
  await buyer.getByTestId('swap-amount').fill('150.000');
  await expect(buyer.getByTestId('swap-result')).toContainText('150.000');
  await buyer.getByTestId('swap-submit').click();
  const sent = buyer.getByTestId('offer-card');
  await expect(sent.getByTestId('swap-listing')).toHaveText(mine);
  await expect(sent.getByTestId('swap-difference')).toContainText('150.000');

  await seller.goto(buyer.url());
  const received = seller.getByTestId('offer-card');
  await expect(received.getByTestId('swap-difference')).toContainText('150.000');
  await received.getByTestId('offer-accept').click();
  await expect(received.getByTestId('swap-accepted')).toBeVisible();
  // Takas ödeme sayfası açmaz: farkı ödeyen alıcı ürünü fark tutarına satın alamaz.
  await buyer.reload();
  await expect(buyer.getByTestId('swap-accepted')).toBeVisible();
  await expect(buyer.getByTestId('offer-card').getByRole('link')).toHaveCount(1);
});
