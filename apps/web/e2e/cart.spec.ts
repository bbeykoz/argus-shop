import { expect, test, type Page } from '@playwright/test';
import {
  messages,
  orderBuyer,
  orderSeller,
  PASSWORD,
  publishFashion,
  randomDigits,
  registerAndLogin,
  storeWithProduct,
  uniqueEmail,
  WEB,
} from './support';

/**
 * Giydirme d2 (ADR-0100): iki mağazadan iki ürün sepete eklenir ve tek ödemeyle alınır; her ürün
 * ayrı sipariştir. Kart reddinden sonra aynı sepet yeniden ödenir ya da vazgeçilir. Mağaza olmayan satıcının
 * ilanında "Sepete Ekle" yoktur.
 */

const t = messages('tr');

/** Satıcının penceresini kapatır, ürün adresini döner. */
async function closeOwner({ owner, url }: { owner: Page; url: string }): Promise<string> {
  await owner.context().close();
  return url;
}

async function addToCart(page: Page, url: string, count: number): Promise<void> {
  await page.goto(url);
  await page.getByTestId('add-to-cart').click();
  await expect(page.getByTestId('add-to-cart-go')).toBeVisible();
  await expect(page.getByTestId('nav-cart-count')).toHaveText(String(count));
}

/** Sepeti onaylar, adresi doldurur ve ödeme kuruluşunun sayfasına geçer. */
async function approveAndPay(buyer: Page, total: string): Promise<void> {
  await buyer.getByTestId('cart-approve').click();
  await expect(buyer.getByTestId('cart-checkout')).toBeVisible();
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
}

test('TR: iki mağaza, tek ödeme, iki sipariş; red, vazgeçme ve yeniden ödeme', async ({
  browser,
}) => {
  test.setTimeout(420_000);
  const suffix = randomDigits(6);
  const names = [`Lale Butik ${suffix}`, `Can Spor ${suffix}`] as const;
  const titles = [`Saten elbise ${suffix}`, `Koşu montu ${suffix}`] as const;
  const [first, second, buyer] = await Promise.all([
    storeWithProduct(browser, names[0], titles[0]).then(closeOwner),
    storeWithProduct(browser, names[1], titles[1]).then(closeOwner),
    orderBuyer(browser),
  ]);

  // Telefonu doğrulanmamış üye adres formunu boşuna doldurmaz: doğrulamaya yönlendirilir.
  const newcomer = await (await browser.newContext()).newPage();
  await registerAndLogin(newcomer, WEB.TR, 'tr', {
    email: uniqueEmail('e2e-yeni-tr'),
    password: PASSWORD,
    displayName: 'Deniz',
  });
  await addToCart(newcomer, first!, 1);
  await newcomer.goto(`${WEB.TR}/tr/sepet/odeme`);
  await expect(newcomer.getByTestId('cart-verify-phone')).toBeVisible();
  await expect(newcomer.getByTestId('cart-pay')).toHaveCount(0);
  await newcomer.context().close();

  // Boş sepet mağazalara yönlendirir.
  await buyer.getByTestId('nav-cart').click();
  await expect(buyer.getByTestId('cart-empty')).toBeVisible();

  await addToCart(buyer, first!, 1);
  await addToCart(buyer, second!, 2);
  await buyer.getByTestId('add-to-cart-go').click();
  await expect(buyer).toHaveURL(`${WEB.TR}/tr/sepet`);
  await expect(buyer.getByTestId('cart-store')).toHaveCount(2);
  for (const [i, name] of names.entries()) {
    const group = buyer.getByTestId('cart-store').filter({ hasText: name });
    await expect(group.getByTestId('cart-line')).toContainText(titles[i]!);
  }

  // Çıkar ve geri ekle: sayaç sayfa yenilenmeden değişir.
  await buyer
    .getByTestId('cart-line')
    .filter({ hasText: titles[1] })
    .getByTestId('cart-remove')
    .click();
  await expect(buyer.getByTestId('cart-line')).toHaveCount(1);
  await expect(buyer.getByTestId('nav-cart-count')).toHaveText('1');
  await addToCart(buyer, second!, 2);
  await buyer.getByTestId('nav-cart').click();

  const total = (await buyer.getByTestId('cart-total').textContent())?.trim() ?? '';
  // Telefonda onay düğmesi alttaki çubuktadır; canlı destek düğmesi onu örtmez.
  await buyer.setViewportSize({ width: 390, height: 844 });
  await buyer.getByTestId('live-chat-button').click({ trial: true });
  await buyer.getByTestId('cart-approve-mobile').click({ trial: true, timeout: 5_000 });
  await buyer.setViewportSize({ width: 1280, height: 720 });
  await approveAndPay(buyer, total);

  // Kart reddi: siparişler bekler, ürünler sepette "ödeme bekliyor" altında.
  await buyer.getByTestId('dev-pay-failure').click();
  await expect(buyer.getByTestId('group-status')).toHaveAttribute('data-status', 'PENDING');
  await expect(buyer.getByTestId('group-declined')).toBeVisible();
  await buyer.getByTestId('nav-cart').click();
  await expect(buyer.getByTestId('cart-pending')).toBeVisible();
  await expect(buyer.getByTestId('cart-line')).toHaveCount(0);

  // Vazgeç: ürünler beklemeden sepete döner; sepet yeniden onaylanabilir.
  await buyer.getByTestId('cart-pending-cancel').click();
  await expect(buyer.getByTestId('cart-line')).toHaveCount(2);
  await expect(buyer.getByTestId('cart-pending')).toHaveCount(0);
  await approveAndPay(buyer, total);
  await buyer.getByTestId('dev-pay-failure').click();
  await expect(buyer.getByTestId('group-cancel')).toBeVisible();
  await buyer.getByTestId('nav-cart').click();

  // Yeniden dene: tek ödeme iki siparişi de öder.
  await buyer.getByTestId('cart-pending-pay').click();
  await buyer.getByTestId('group-pay').click();
  await buyer.getByTestId('dev-pay-success').click();
  await expect(buyer.getByTestId('group-status')).toHaveAttribute('data-status', 'PAID');
  await expect(buyer.getByTestId('group-order')).toHaveCount(2);
  for (const title of titles) {
    await expect(buyer.getByTestId('group-order').filter({ hasText: title })).toContainText(
      t('orders.status.PAID'),
    );
  }
  await expect(buyer.getByTestId('nav-cart-count')).toBeHidden();
  await buyer.getByTestId('group-order').first().click();
  await expect(buyer.getByTestId('order-status')).toHaveText(t('orders.status.PAID'));
});

test('TR: mağaza olmayan satıcının ilanında sepete ekle yok', async ({ browser }) => {
  test.setTimeout(240_000);
  const seller = await (await browser.newContext()).newPage();
  await orderSeller(seller);
  const url = await publishFashion(seller, `Keten gömlek ${randomDigits(6)}`, ['SHIPPING']);
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(url);
  await expect(visitor.getByTestId('safe-pay')).toBeVisible();
  await expect(visitor.getByTestId('add-to-cart')).toHaveCount(0);
  await visitor.getByTestId('nav-cart').click();
  await expect(visitor).toHaveURL(/\/tr\/giris\?next=/);
});
