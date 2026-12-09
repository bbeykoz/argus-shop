import { expect, test, type Browser, type Page } from '@playwright/test';
import {
  API,
  messageWithSubject,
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
 * Faz 5 kabul kriterleri (ADR-0032/0033/0036): Güvenli Öde ile satın alma, ödeme kuruluşu
 * sayfası (geliştirme taklidi), bloke, kargo kodu ve takip bildirimi, alıcı onayı, satıcı
 * bildirimi (zil + e-posta), cüzdan ve para çekme; elden teslimde satıcının kodu; BG'de Econt
 * ofisine kapıda ödeme.
 */

const t = messages('tr');
const to = (key: string) => t(`orders.${key}`);
const tn = messages('tr', 'notifications');

async function seller(page: Page): Promise<string> {
  const email = uniqueEmail('e2e-satici-tr');
  await registerAndLogin(page, WEB.TR, 'tr', { email, password: PASSWORD, displayName: 'Ayşe' });
  const subscriber = `532${randomDigits(7)}`;
  await verifyPhone(page, 'tr', `0${subscriber}`, `+90${subscriber}`);
  await prepareSeller(page, { first: 'Ayşe', last: 'Yılmaz' });
  return email;
}

async function buyer(browser: Browser, market: 'TR' | 'BG' = 'TR'): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  const locale = market === 'TR' ? 'tr' : 'bg';
  await registerAndLogin(page, WEB[market], locale, {
    email: uniqueEmail(`e2e-alici-${locale}`),
    password: PASSWORD,
    displayName: 'Mehmet',
  });
  const subscriber = market === 'TR' ? `533${randomDigits(7)}` : `89${randomDigits(7)}`;
  const code = market === 'TR' ? '+90' : '+359';
  await verifyPhone(page, locale, `0${subscriber}`, `${code}${subscriber}`);
  return page;
}

/** Geliştirme kargo firmasının imzalı takip bildirimleri. */
async function advance(market: 'tr' | 'bg', tracking: string, statuses: readonly string[]) {
  for (const status of statuses) {
    const response = await fetch(`${API}/v1/dev/shipments/${market}/${tracking}/advance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    expect(response.status).toBe(200);
  }
}

/** Ödeme kuruluşunun (taklit) sayfasında öder; sipariş sayfasına dönülür. */
async function payOnProviderPage(page: Page, amount: RegExp): Promise<void> {
  await expect(page.getByTestId('dev-payment')).toBeVisible();
  await expect(page.getByTestId('dev-payment-amount')).toHaveText(amount);
  await page.getByTestId('dev-pay-success').click();
  await expect(page.getByTestId('order-page')).toBeVisible();
  await expect(page.getByTestId('order-status')).toHaveText(to('status.PAID'));
}

async function openSale(page: Page, title: string, base = `${WEB.TR}/tr/hesabim/siparisler`) {
  await page.goto(base);
  await page.getByTestId('orders-tab-seller').click();
  await page.getByTestId('order-row').filter({ hasText: title }).click();
  await expect(page.getByTestId('order-page')).toBeVisible();
}

test('TR: kargolu Güvenli Öde → ödeme → kargo kodu → teslim → alıcı onayı', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  const sellerEmail = await seller(page);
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

  // Satıcı: "ürününüz satıldı" zilde ve e-postada (kapatılamaz); bağlantı siparişe gider.
  const sold = await messageWithSubject(sellerEmail, tn('types.orderPaid.title'));
  expect(sold).toContain(title);
  expect(sold).toContain('1.187,97');
  await page.goto(`${WEB.TR}/tr/bildirimler`);
  const notice = page.getByTestId('notifications').getByRole('link').filter({ hasText: title });
  await expect(notice).toContainText(tn('types.orderPaid.title'));
  await notice.click();
  await expect(page.getByTestId('order-page')).toBeVisible();

  // Satıcı: Sattıklarım → kargo kodu oluşturur; adres ödemeden sonra görünür.
  await openSale(page, title);
  await expect(page.getByTestId('order-address')).toContainText('Bahariye Cad.');
  await expect(page.getByTestId('order-amounts')).toContainText('1.187,97');
  await page.getByTestId('ship-submit').click();
  await expect(page.getByTestId('shipment-code')).toBeVisible();
  const tracking = (await page.getByTestId('tracking-number').textContent())?.trim() ?? '';
  expect(tracking).toMatch(/^\d{12}$/);

  // Kargo firmasının imzalı takip bildirimleri (geliştirme taklidi).
  await advance('tr', tracking, ['ACCEPTED', 'DELIVERED']);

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

  // Cüzdan: kazanç çekilebilir; ilk çekim incelemeye düşer, tutar beklemeye geçer.
  const tw = (key: string) => t(`wallet.${key}`);
  await page.goto(`${WEB.TR}/tr/hesabim/cuzdan`);
  await expect(page.getByTestId('wallet-available')).toHaveText(/1\.187,97/);
  await expect(page.getByTestId('wallet-transaction').first()).toContainText(
    tw('transactions.kind.sale'),
  );
  await expect(page.getByTestId('withdraw-amount')).toHaveValue('1.187,97');
  await page.getByTestId('withdraw-submit').click();
  await expect(page.getByTestId('wallet-open-withdrawal')).toBeVisible();
  await expect(page.getByTestId('withdrawal-row')).toContainText(tw('withdrawals.status.REVIEW'));
  await expect(page.getByTestId('wallet-pending')).toHaveText(/1\.187,97/);
  await expect(page.getByTestId('wallet-available')).toHaveText(/0,00/);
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

test('BG: Econt ofisine kapıda ödeme → gönderi kodu → tahsilat; komisyon cüzdandan', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  const tb = messages('bg');
  const ob = (key: string) => tb(`orders.${key}`);
  // Kapıda ödemede satıcı hesabı (ödeme kuruluşu) gerekmez; telefon doğrulaması yeterli.
  await registerAndLogin(page, WEB.BG, 'bg', {
    email: uniqueEmail('e2e-satici-bg'),
    password: PASSWORD,
    displayName: 'Мария',
  });
  const subscriber = `88${randomDigits(7)}`;
  await verifyPhone(page, 'bg', `0${subscriber}`, `+359${subscriber}`);
  const title = `Червена рокля ${randomDigits(5)}`;
  const listingUrl = await publishFashion(page, title, ['SHIPPING'], 'BG');

  const shopper = await buyer(browser, 'BG');
  await shopper.goto(listingUrl);
  await shopper.getByTestId('safe-pay').click();
  await expect(shopper.getByTestId('buy-page')).toBeVisible();
  await shopper.getByTestId('fulfillment-CASH_ON_DELIVERY').check();
  await shopper.getByTestId('address-kind-POINT').check();
  await shopper.getByLabel(ob('checkout.fullName'), { exact: true }).fill('Иван Петров');
  await shopper.getByLabel(ob('checkout.phone'), { exact: true }).fill('0888 123 456');
  await shopper
    .getByLabel(ob('checkout.carrier'), { exact: true })
    .selectOption({ label: ob('carriers.econt') });
  await shopper.getByLabel(ob('checkout.pointCode'), { exact: true }).fill('SOF-1234');
  await expect(shopper.getByTestId('checkout-total')).toContainText('€');
  await shopper.getByTestId('checkout-submit').click();
  await expect(shopper.getByTestId('order-page')).toBeVisible();
  await expect(shopper.getByTestId('order-status')).toHaveText(ob('status.AWAITING_SHIPMENT'));

  // Satıcı: zilde kapıda ödemeli sipariş; yalnızca platform gönderi kodu (kurye tahsil eder).
  await page.goto(`${WEB.BG}/bg/izvestiya`);
  await expect(
    page.getByTestId('notifications').getByRole('link').filter({ hasText: title }),
  ).toContainText(messages('bg', 'notifications')('types.orderCodPlaced.title'));
  await openSale(page, title, `${WEB.BG}/bg/profil/porachki`);
  await expect(page.getByTestId('order-address')).toContainText('SOF-1234');
  await page.getByTestId('ship-submit').click();
  await expect(page.getByTestId('shipment-code')).toBeVisible();
  const tracking = (await page.getByTestId('tracking-number').textContent())?.trim() ?? '';
  await advance('bg', tracking, ['ACCEPTED', 'DELIVERED']);
  await page.reload();
  await expect(page.getByTestId('order-status')).toHaveText(ob('status.COMPLETED'));

  // Nakit kuryeden satıcıya; %5 komisyon (62,53 €) cüzdanda borç olarak görünür.
  await page.goto(`${WEB.BG}/bg/profil/portfeyl`);
  await expect(page.getByTestId('wallet-debt')).toHaveText(/62,53/);
  await expect(page.getByTestId('wallet-not-ready')).toBeVisible();
  await shopper.context().close();
});
