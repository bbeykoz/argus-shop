import { expect, test, type Page } from '@playwright/test';
import {
  ADMIN,
  adminSession,
  advanceShipment,
  blockPng,
  ledgerByType,
  messages,
  orderBuyer,
  orderSeller,
  payOnProviderPage,
  publishFashion,
  randomDigits,
  WEB,
} from './support';

/**
 * Faz 7 kabul kriteri (ADR-0044/0046): uyuşmazlık açma → kanıt → hakem kararı → otomatik para
 * hareketi; karar deftere doğru yansır. İlk karar itiraz süresi bekler; itirazdaki karar kesin
 * ve hemen uygulanır (48 saat beklemeden para hareketi bu yoldan görülür).
 */

const t = messages('tr');
const td = (key: string) => t(`disputes.${key}`);
const to = (key: string) => t(`orders.${key}`);
const ta = messages('tr', 'admin');

const evidence = (name: string) => ({ name, mimeType: 'image/png', buffer: blockPng() });

async function attach(page: Page, name: string): Promise<void> {
  await page.getByTestId('evidence-input').setInputFiles(evidence(name));
  await expect(page.getByTestId('evidence-list')).toContainText(name);
}

/** Hakem kuyruktaki uyuşmazlığı açar, üstlenir ve gerekçeli karar verir. */
async function decide(admin: Page, title: string, outcome: string, reason: string) {
  await admin.goto(`${ADMIN}/tr/tr/disputes`);
  await admin.getByTestId('dispute-item').getByRole('link', { name: title }).click();
  await expect(admin.getByTestId('dispute-detail')).toBeVisible();
  await expect(admin.getByTestId('dispute-evidence').locator('li').first()).toBeVisible();
  await admin.getByTestId('dispute-claim').getByRole('button').click();
  await expect(admin.getByTestId('dispute-owner')).toHaveText(ta('disputes.ownerMe'));
  const form = admin.getByTestId('dispute-decision');
  await form.getByLabel(ta('disputes.decide.outcome'), { exact: true }).selectOption(outcome);
  await form.getByLabel(ta('disputes.decide.reason'), { exact: true }).fill(reason);
  await form.getByRole('button', { name: ta('disputes.decide.submit') }).click();
}

test('TR: sorun bildir (kanıt) → satıcı itirazı → hakem → itiraz → kesin karar → iade ve defter', async ({
  page,
  browser,
}) => {
  test.setTimeout(480_000);
  await orderSeller(page);
  const title = `Çatlak kupa seti ${randomDigits(5)}`;
  const listingUrl = await publishFashion(page, title, ['SHIPPING']);

  // Alıcı satın alır ve öder (1.250,50 + 119,90 kargo).
  const shopper = await orderBuyer(browser);
  await shopper.goto(listingUrl);
  await shopper.getByTestId('safe-pay').click();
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
  const orderUrl = shopper.url();
  const orderId = orderUrl.split('/').pop() ?? '';
  expect(orderId).toMatch(/^tr_[0-9a-f-]{36}$/);

  // Satıcı kargolar; kargo teslim bildirir.
  await page.goto(orderUrl);
  await page.getByTestId('ship-submit').click();
  const tracking = (await page.getByTestId('tracking-number').textContent())?.trim() ?? '';
  await advanceShipment('tr', tracking, ['ACCEPTED', 'DELIVERED']);

  // Alıcı: sipariş sayfasından sorun bildirir; hasar için kanıt zorunlu.
  await shopper.reload();
  await expect(shopper.getByTestId('order-status')).toHaveText(to('status.DELIVERED'));
  await shopper.getByTestId('order-report-issue').click();
  await expect(shopper.getByTestId('dispute-open-form')).toBeVisible();
  await shopper.getByTestId('dispute-reason-DAMAGED').check();
  await shopper
    .getByTestId('dispute-description')
    .fill('Kupaların ikisi çatlak geldi; kutu sağlamdı. Fotoğraflar ekte.');
  await attach(shopper, 'catlak.png');
  await shopper.getByTestId('dispute-open-submit').click();
  await expect(shopper.getByTestId('dispute-status')).toHaveText(td('status.AWAITING_SELLER'));
  await expect(shopper.getByTestId('dispute-deadline')).toBeVisible();
  await expect(shopper.getByTestId('dispute-evidence').locator('img')).toHaveCount(1);

  // Satıcı: sipariş sayfasındaki bağlantıyla uyuşmazlığa gider, kanıtla itiraz eder.
  await page.goto(orderUrl);
  await expect(page.getByTestId('order-status')).toHaveText(to('status.REFUND_REQUESTED'));
  await page.getByTestId('order-dispute-link').click();
  await expect(page.getByTestId('dispute-explain')).toHaveText(
    td('explain.AWAITING_SELLER.seller'),
  );
  await page.getByTestId('dispute-contest-open').click();
  await page
    .getByTestId('dispute-contest-statement')
    .fill('Kupalar balonlu naylonla sarılıp gönderildi; paketleme fotoğrafı ekte.');
  await attach(page, 'paket.png');
  await page.getByTestId('dispute-contest-submit').click();
  await expect(page.getByTestId('dispute-status')).toHaveText(td('status.IN_ARBITRATION'));

  // Hakem 1: satıcı lehine karar (itiraz süresi başlar, para henüz hareket etmez).
  const firstArbiter = await adminSession(browser, 'ARBITER');
  await decide(firstArbiter, title, 'SELLER_FAVOR', 'Paketleme kanıtı yeterli görüldü.');
  await expect(firstArbiter.getByTestId('dispute-status')).toHaveText(
    ta('disputes.status.DECIDED'),
  );
  expect(ledgerByType('tr', orderId).ESCROW).toBe(137_040);

  // Alıcı karara itiraz eder.
  await shopper.goto(`${WEB.TR}/tr/hesabim/siparisler/${orderId}/sorun`);
  await expect(shopper.getByTestId('dispute-decision')).toContainText(td('outcome.SELLER_FAVOR'));
  await expect(shopper.getByTestId('dispute-decision-reason')).toHaveText(
    'Paketleme kanıtı yeterli görüldü.',
  );
  await shopper.getByTestId('dispute-appeal-open').click();
  await shopper
    .getByTestId('dispute-appeal-statement')
    .fill('Kutunun içindeki çatlaklar gönderimden önce de vardı; fotoğraflara bakın.');
  await shopper.getByTestId('dispute-appeal-submit').click();
  await expect(shopper.getByTestId('dispute-status')).toHaveText(td('status.IN_ARBITRATION'));
  await expect(shopper.getByTestId('dispute-appeal')).toBeVisible();

  // Hakem 2 (ilk kararı vermeyen): tam iade; itirazdaki karar kesin, hemen uygulanır.
  const secondArbiter = await adminSession(browser, 'ARBITER');
  await decide(secondArbiter, title, 'FULL_REFUND', 'Çatlak izleri taşımaya işaret ediyor.');
  await expect(secondArbiter.getByTestId('dispute-status')).toHaveText(
    ta('disputes.status.RESOLVED'),
  );

  // Alıcı: ödemenin tamamı iade edildi.
  await shopper.reload();
  await expect(shopper.getByTestId('dispute-status')).toHaveText(td('outcome.FULL_REFUND'));
  await expect(shopper.getByTestId('dispute-amounts')).toContainText('1.370,40');
  await expect(shopper.getByTestId('dispute-timeline')).toContainText(td('timeline.resolved'));
  await shopper.goto(orderUrl);
  await expect(shopper.getByTestId('order-status')).toHaveText(to('status.REFUNDED'));

  // Satıcı: haksız çıktı; gidiş kargosu satıcıdan alınır.
  await page.goto(`${WEB.TR}/tr/hesabim/siparisler/${orderId}/sorun`);
  await expect(page.getByTestId('dispute-amounts')).toContainText('119,90');

  // Defter: bloke boşaldı, alıcıya tam iade, kargo bedeli satıcının bakiyesinden; toplam sıfır.
  const ledger = ledgerByType('tr', orderId);
  expect(ledger.ESCROW).toBe(0);
  expect(ledger.REFUNDS).toBe(137_040);
  expect(ledger.SELLER_AVAILABLE).toBe(-11_990);
  expect(Object.values(ledger).reduce((sum, value) => sum + value, 0)).toBe(0);

  await Promise.all([
    shopper.context().close(),
    firstArbiter.context().close(),
    secondArbiter.context().close(),
  ]);
});
