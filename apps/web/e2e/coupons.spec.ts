import { expect, test } from '@playwright/test';
import {
  adminSession,
  messages,
  orderBuyer,
  orderSeller,
  payOnProviderPage,
  publishFashion,
  randomDigits,
  storeWithProduct,
  WEB,
} from './support';

/**
 * Rakip 2 (ADR-0119): mağaza kupon açar, alıcı ürün sayfasında kuponlu fiyatı görür ve sepette
 * uygular; panelden açılan Argus kuponu tek ürün alımında geçer.
 */

const t = messages('tr');
const errors = messages('tr', 'payment');
const ta = messages('tr', 'admin');

test('TR: mağaza kuponu ürün sayfasında, sepette ve siparişte', async ({ browser }) => {
  test.setTimeout(420_000);
  const suffix = randomDigits(6);
  const code = `YAZ${suffix}`;
  const [{ owner, url }, buyer] = await Promise.all([
    storeWithProduct(browser, `Ece Butik ${suffix}`, `Keten elbise ${suffix}`),
    orderBuyer(browser),
  ]);

  // Satıcı kuponu açar; bilet listede görünür.
  await owner.goto(`${WEB.TR}/tr/hesabim/magaza`);
  await owner.getByTestId('store-coupons-link').click();
  await expect(owner).toHaveURL(`${WEB.TR}/tr/hesabim/magaza/kuponlar`);
  const form = owner.getByTestId('coupon-form');
  await form.getByLabel(t('coupons.form.code'), { exact: true }).fill(`argus-${suffix}`);
  await form.getByLabel(t('coupons.form.percent'), { exact: true }).fill('20');
  await form.getByTestId('coupon-create').click();
  await expect(form.getByText(t('coupons.form.errors.code'))).toBeVisible();
  await form.getByLabel(t('coupons.form.code'), { exact: true }).fill(code.toLowerCase());
  await form.getByTestId('coupon-create').click();
  await expect(form.getByText(t('coupons.form.created'))).toBeVisible();
  const managed = owner.getByTestId('managed-coupon');
  await expect(managed).toHaveCount(1);
  await expect(managed).toContainText(code);

  // Alıcı: 1.250,50 ₺ ürün kuponla 1.000,40 ₺.
  await buyer.goto(url);
  await expect(buyer.getByTestId('product-coupon-price')).toHaveText(/1\.000,40/);
  await buyer.getByTestId('add-to-cart').click();
  await buyer.getByTestId('add-to-cart-go').click();

  // Yanlış kod nedenini söyler, tutar değişmez.
  await buyer.getByTestId('coupon-input').fill('YOKBOYLE');
  await buyer.getByTestId('coupon-apply').click();
  await expect(buyer.getByTestId('coupon-box').getByRole('alert')).toContainText(
    errors('errors.couponNotFound'),
  );
  // Mağazanın bileti tek dokunuşla uygulanır.
  await buyer.getByTestId(`cart-coupon-${code}`).click();
  await expect(buyer.getByTestId('coupon-applied')).toContainText('250,10');
  await expect(buyer).toHaveURL(`${WEB.TR}/tr/sepet?coupon=${code}`);

  const total = (await buyer.getByTestId('cart-total').textContent())?.trim() ?? '';
  await buyer.getByTestId('cart-approve').click();
  await expect(buyer.getByTestId('cart-checkout')).toBeVisible();
  await expect(buyer.getByTestId('coupon-applied')).toBeVisible();
  await buyer.getByLabel(t('orders.checkout.fullName'), { exact: true }).fill('Mehmet Demir');
  await buyer.getByLabel(t('orders.checkout.phone'), { exact: true }).fill('0533 123 45 67');
  await buyer.getByTestId('address-region').selectOption({ label: 'İstanbul' });
  await expect(
    buyer.getByTestId('address-place').locator('option', { hasText: 'Kadıköy' }),
  ).toHaveCount(1);
  await buyer.getByTestId('address-place').selectOption({ label: 'Kadıköy' });
  await buyer.getByLabel(t('orders.checkout.line'), { exact: true }).fill('Bahariye Cad. No: 5');
  await expect(buyer.getByTestId('cart-pay')).toContainText(total);
  await buyer.getByTestId('cart-pay').click();
  await expect(buyer.getByTestId('dev-payment-amount')).toHaveText(total);
  await buyer.getByTestId('dev-pay-success').click();
  await expect(buyer.getByTestId('group-status')).toHaveAttribute('data-status', 'PAID');
  await buyer.getByTestId('group-order').first().click();
  await expect(buyer.getByTestId('order-discount')).toContainText('250,10');

  // Satıcı verilen indirimi görür ve kuponu kapatır; alıcı artık görmez.
  await owner.reload();
  await expect(managed).toContainText('250,10');
  await managed.getByTestId('coupon-disable').click();
  await expect(managed).toHaveAttribute('data-state', 'DISABLED');
  await buyer.goto(url);
  await expect(buyer.getByTestId('product-coupon')).toHaveCount(0);
});

test('TR: panelden açılan Argus kuponu tek ürün alımında geçer', async ({ browser }) => {
  test.setTimeout(420_000);
  const code = `ARGUS${randomDigits(6)}`;
  const seller = await (await browser.newContext()).newPage();
  const [url, buyer, admin] = await Promise.all([
    orderSeller(seller).then(() =>
      publishFashion(seller, `Keten ceket ${randomDigits(6)}`, ['PICKUP']),
    ),
    orderBuyer(browser),
    adminSession(browser, 'FINANCE'),
  ]);
  await admin
    .getByRole('navigation', { name: ta('nav.label') })
    .getByRole('link', { name: ta('nav.coupons'), exact: true })
    .click();
  const form = admin.getByTestId('coupon-form');
  await form.getByLabel(ta('coupons.form.code'), { exact: true }).fill(code);
  await form.getByLabel(ta('coupons.form.value'), { exact: true }).fill('10');
  await form.getByRole('button', { name: ta('coupons.form.create') }).click();
  const row = admin.getByTestId('coupon-item').filter({ hasText: code });
  await expect(row).toBeVisible();

  await buyer.goto(url);
  await buyer.getByTestId('safe-pay').click();
  await expect(buyer.getByTestId('checkout-total')).toHaveText(/1\.250,50/);
  // Boşluklu ve küçük harfli yazım da geçer; Enter siparişi göndermez.
  await buyer.getByTestId('coupon-input').fill(` ${code.toLowerCase()} `);
  await buyer.getByTestId('coupon-input').press('Enter');
  await expect(buyer.getByTestId('checkout-discount')).toContainText('10,00');
  await expect(buyer.getByTestId('checkout-total')).toHaveText(/1\.240,50/);
  await buyer.getByTestId('coupon-remove').click();
  await expect(buyer.getByTestId('checkout-total')).toHaveText(/1\.250,50/);
  await buyer.getByTestId(`coupon-suggestion-${code}`).click();
  await expect(buyer.getByTestId('checkout-total')).toHaveText(/1\.240,50/);
  await buyer.getByTestId('checkout-submit').click();
  await payOnProviderPage(buyer, /1\.240,50/);

  // Diğer testlerin ödeme sayfasında öneri olarak kalmasın.
  await row.getByTestId('coupon-disable').getByRole('button').click();
  await expect(row).toContainText(ta('coupons.state.DISABLED'));
});
