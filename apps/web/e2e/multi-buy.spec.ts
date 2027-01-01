import { expect, test } from '@playwright/test';
import {
  messages,
  orderBuyer,
  publishFashion,
  randomDigits,
  storeWithProduct,
  WEB,
} from './support';

/**
 * Çoklu alım indirimi (ADR-0144): mağaza "2 al 1 öde" açar; alıcı ürün sayfasından paketi kurar,
 * indirim sepette kendiliğinden düşer ve kampanya kapanınca kalkar.
 */

const t = messages('tr');

test('TR: mağaza kampanya açar, alıcı paketi kurar, sepet indirimi düşer', async ({ browser }) => {
  test.setTimeout(420_000);
  const suffix = randomDigits(6);
  const second = `Keten pantolon ${suffix}`;
  const [{ owner, url }, buyer] = await Promise.all([
    storeWithProduct(browser, `Defne Butik ${suffix}`, `Keten gömlek ${suffix}`),
    orderBuyer(browser),
  ]);
  await publishFashion(owner, second, ['SHIPPING']);

  // Satıcı: örnek hesap kendi iki ürünüyle; iki ürün de 1.250,50 ₺.
  await owner.goto(`${WEB.TR}/tr/hesabim/magaza`);
  await owner.getByTestId('store-multi-buy-link').click();
  await expect(owner).toHaveURL(`${WEB.TR}/tr/hesabim/magaza/coklu-alim`);
  const form = owner.getByTestId('multi-buy-form');
  await form.getByTestId('multi-buy-buy').selectOption('2');
  await expect(form.getByTestId('multi-buy-pay')).toHaveValue('1');
  await expect(form.getByTestId('multi-buy-preview')).toContainText('2 al 1 öde');
  await expect(form.getByTestId('multi-buy-preview')).toContainText('2.501,00');
  await form.getByTestId('multi-buy-create').click();
  await expect(form.getByText(t('multiBuy.form.created'))).toBeVisible();
  const managed = owner.getByTestId('managed-multi-buy');
  await expect(managed).toHaveCount(1);
  await expect(managed).toHaveAttribute('data-state', 'ACTIVE');

  // Alıcı: ürün sayfasındaki kampanya mağazaya bu ürün seçili götürür.
  await buyer.goto(url);
  await buyer.getByTestId('product-multi-buy').getByRole('link').click();
  const product = buyer.getByTestId('multi-buy-product').filter({ hasText: second });
  // İkinci ürün arama dizinine birkaç saniye sonra girer.
  await expect(async () => {
    await buyer.reload();
    await expect(product).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await expect(buyer.getByTestId('multi-buy-slot')).toHaveCount(1);
  await expect(buyer.getByTestId('multi-buy-add')).toBeDisabled();
  await product.click();
  await expect(buyer.getByTestId('multi-buy-free')).toHaveCount(1);
  await expect(buyer.getByTestId('multi-buy-after')).toHaveText(/1\.250,50/);
  await buyer.getByTestId('multi-buy-add').click();
  await expect(buyer.getByTestId('multi-buy-added')).toBeVisible();

  await buyer.goto(`${WEB.TR}/tr/sepet`);
  await expect(buyer.getByTestId('cart-multi-buy')).toHaveAttribute('data-applied', 'true');
  await expect(buyer.getByTestId('cart-multi-buy')).toContainText('1.250,50');

  // Kampanya kapanınca indirim de çağrı da kalkar.
  await managed.getByTestId('multi-buy-disable').click();
  await expect(managed).toHaveAttribute('data-state', 'DISABLED');
  await buyer.reload();
  await expect(buyer.getByTestId('cart-total')).toBeVisible();
  await expect(buyer.getByTestId('cart-multi-buy')).toHaveCount(0);
});
