import { expect, test, type Browser, type Page } from '@playwright/test';
import {
  API,
  messages,
  PASSWORD,
  prepareSeller,
  publishFashion,
  randomDigits,
  registerAndLogin,
  uniqueEmail,
  verifyPhone,
  WEB,
} from './support';

/**
 * Faz 5 kabul kriterleri (ADR-0032/0033): Güvenli Öde ile satın alma, ödeme kuruluşu sayfası
 * (geliştirme taklidi), bloke, kargo kodu ve takip bildirimi, alıcı onayı; elden teslimde
 * satıcının kodu ile tamamlanma.
 */

const t = messages('tr');
const to = (key: string) => t(`orders.${key}`);

async function seller(page: Page): Promise<void> {
  await registerAndLogin(page, WEB.TR, 'tr', {
    email: uniqueEmail('e2e-satici-tr'),
    password: PASSWORD,
    displayName: 'Ayşe',
  });
  const subscriber = `532${randomDigits(7)}`;
  await verifyPhone(page, 'tr', `0${subscriber}`, `+90${subscriber}`);
  await prepareSeller(page, { first: 'Ayşe', last: 'Yılmaz' });
}

async function buyer(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await registerAndLogin(page, WEB.TR, 'tr', {
    email: uniqueEmail('e2e-alici-tr'),
    password: PASSWORD,
    displayName: 'Mehmet',
  });
  const subscriber = `533${randomDigits(7)}`;
  await verifyPhone(page, 'tr', `0${subscriber}`, `+90${subscriber}`);
  return page;
}

/** Ödeme kuruluşunun (taklit) sayfasında öder; sipariş sayfasına dönülür. */
async function payOnProviderPage(page: Page, amount: RegExp): Promise<void> {
  await expect(page.getByTestId('dev-payment')).toBeVisible();
  await expect(page.getByTestId('dev-payment-amount')).toHaveText(amount);
  await page.getByTestId('dev-pay-success').click();
  await expect(page.getByTestId('order-page')).toBeVisible();
  await expect(page.getByTestId('order-status')).toHaveText(to('status.PAID'));
}

async function openSale(page: Page, title: string): Promise<void> {
  await page.goto(`${WEB.TR}/tr/hesabim/siparisler`);
  await page.getByTestId('orders-tab-seller').click();
  await page.getByTestId('order-row').filter({ hasText: title }).click();
  await expect(page.getByTestId('order-page')).toBeVisible();
}

test('TR: kargolu Güvenli Öde → ödeme → kargo kodu → teslim → alıcı onayı', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  await seller(page);
  const title = `Kırmızı elbise ${randomDigits(5)}`;
  const listingUrl = await publishFashion(page, title, ['SHIPPING']);

  // Alıcı: ilan sayfası → satın alma sayfası; tutar sunucunun hesabı (1.250,50 + 119,90 kargo).
  const shopper = await buyer(browser);
  await shopper.goto(listingUrl);
  await shopper.getByTestId('safe-pay').click();
  await expect(shopper.getByTestId('buy-page')).toBeVisible();
  await expect(shopper.getByTestId('checkout-total')).toHaveText(/1\.370,40/);
  await shopper.getByLabel(to('checkout.fullName'), { exact: true }).fill('Mehmet Demir');
  await shopper.getByLabel(to('checkout.phone'), { exact: true }).fill('0533 123 45 67');
  await shopper.getByTestId('address-region').selectOption({ label: 'İstanbul' });
  await expect(
    shopper.getByTestId('address-place').locator('option', { hasText: 'Kadıköy' }),
  ).toHaveCount(1);
  await shopper.getByTestId('address-place').selectOption({ label: 'Kadıköy' });
  await shopper.getByLabel(to('checkout.line'), { exact: true }).fill('Bahariye Cad. No: 5 D: 3');
  await shopper.getByTestId('checkout-submit').click();
  await payOnProviderPage(shopper, /1\.370,40/);
  await expect(shopper.getByTestId('order-deadline')).toBeVisible();

  // İlan rezerve: ikinci kez satın alınamaz.
  await shopper.goto(listingUrl);
  await expect(shopper.getByTestId('safe-pay')).toHaveCount(0);

  // Satıcı: Sattıklarım → kargo kodu oluşturur; adres ödemeden sonra görünür.
  await openSale(page, title);
  await expect(page.getByTestId('order-address')).toContainText('Bahariye Cad.');
  await expect(page.getByTestId('order-amounts')).toContainText('1.187,97');
  await page.getByTestId('ship-submit').click();
  await expect(page.getByTestId('shipment-code')).toBeVisible();
  const tracking = (await page.getByTestId('tracking-number').textContent())?.trim() ?? '';
  expect(tracking).toMatch(/^\d{12}$/);

  // Kargo firmasının imzalı takip bildirimleri (geliştirme taklidi).
  for (const status of ['ACCEPTED', 'DELIVERED']) {
    const response = await fetch(`${API}/v1/dev/shipments/tr/${tracking}/advance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    expect(response.status).toBe(200);
  }

  // Alıcı onaylar: para satıcıya geçer.
  await shopper.goto(`${WEB.TR}/tr/hesabim/siparisler`);
  await shopper.getByTestId('order-row').filter({ hasText: title }).click();
  await expect(shopper.getByTestId('order-status')).toHaveText(to('status.DELIVERED'));
  await expect(shopper.getByTestId('order-shipment')).toContainText(to('shipment.DELIVERED'));
  await shopper.getByTestId('order-approve').click();
  await shopper.getByTestId('order-approve-confirm').click();
  await expect(shopper.getByTestId('order-status')).toHaveText(to('status.COMPLETED'));
  await expect(shopper.getByTestId('order-events')).toContainText(to('events.approved'));

  await page.reload();
  await expect(page.getByTestId('order-status')).toHaveText(to('status.COMPLETED'));
  await shopper.context().close();
});

test('TR: elden teslim → ödeme → satıcının kodu → tamamlandı; yanlış kod reddedilir', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  await seller(page);
  const title = `Mavi ceket ${randomDigits(5)}`;
  const listingUrl = await publishFashion(page, title, ['PICKUP']);

  const shopper = await buyer(browser);
  await shopper.goto(listingUrl);
  await shopper.getByTestId('safe-pay').click();
  await expect(shopper.getByTestId('checkout-total')).toHaveText(/1\.250,50/);
  await expect(shopper.getByTestId('checkout-address')).toHaveCount(0);
  await shopper.getByTestId('checkout-submit').click();
  await payOnProviderPage(shopper, /1\.250,50/);

  // Satıcı: QR ve 6 haneli kod.
  await openSale(page, title);
  await expect(page.getByTestId('handover-qr')).toBeVisible();
  const pin = (await page.getByTestId('handover-pin').textContent())?.trim() ?? '';
  expect(pin).toMatch(/^\d{6}$/);

  // Alıcı: yanlış kod reddedilir, doğru kod (boşluklu yazım) teslimi tamamlar.
  await shopper.reload();
  const wrong = pin === '000000' ? '111111' : '000000';
  await shopper.getByTestId('handover-input').fill(wrong);
  await shopper.getByTestId('handover-submit').click();
  await expect(shopper.getByTestId('handover-entry').getByRole('alert')).toBeVisible();
  await shopper.getByTestId('handover-input').fill(`${pin.slice(0, 3)} ${pin.slice(3)}`);
  await shopper.getByTestId('handover-submit').click();
  await expect(shopper.getByTestId('order-status')).toHaveText(to('status.COMPLETED'));

  await page.reload();
  await expect(page.getByTestId('order-status')).toHaveText(to('status.COMPLETED'));
  await expect(page.getByTestId('handover-code')).toHaveCount(0);
  await shopper.context().close();
});
