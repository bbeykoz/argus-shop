import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  ADMIN,
  adminSession,
  messages,
  orderBuyer,
  PASSWORD,
  payOnProviderPage,
  prepareSeller,
  publishFashion,
  randomDigits,
  registerAndLogin,
  uniqueEmail,
  verifyPhone,
  WEB,
} from './support';

/**
 * Faz 8b (ADR-0053): finans görevlisi panoda bekleyen işleri görür, satıcının ilk para çekme
 * talebini gerekçeyle reddeder (tutar bakiyeye döner), yeni talebi onaylar; kuruluş komutları
 * ve mutabakat sayfaları açılır.
 */

const t = messages('tr');
const ta = messages('tr', 'admin');
const tw = (key: string) => t(`wallet.${key}`);

/**
 * İnceleme kuyruğu eskiden yeniye sayfalıdır: aynı veritabanında önceki koşulardan kalan
 * talepler varken yeni talep sonraki sayfalardadır. İlk sayfadan başlayıp talebi bulana kadar
 * ilerler.
 */
async function showOnQueue(admin: Page, item: Locator) {
  await admin.goto(`${ADMIN}/tr/tr/withdrawals?status=REVIEW`);
  const next = admin.getByRole('link', { name: ta('users.next'), exact: true });
  await expect(admin.getByTestId('withdrawal-item').first()).toBeVisible();
  while ((await item.count()) === 0 && (await next.count()) > 0) {
    await next.click();
    await admin.waitForURL(/page=\d+/);
    await expect(admin.getByTestId('withdrawal-item').first()).toBeVisible();
  }
}

test('TR: finans panosu, para çekme reddi ve onayı', async ({ page, browser }) => {
  test.setTimeout(300_000);
  const sellerName = `Finans Satıcı ${randomDigits(6)}`;
  await registerAndLogin(page, WEB.TR, 'tr', {
    email: uniqueEmail('e2e-finans-satici'),
    password: PASSWORD,
    displayName: sellerName,
  });
  const subscriber = `532${randomDigits(7)}`;
  await verifyPhone(page, 'tr', `0${subscriber}`, `+90${subscriber}`);
  await prepareSeller(page, { first: 'Ayşe', last: 'Yılmaz' });
  const title = `Yeşil kazak ${randomDigits(5)}`;
  const listingUrl = await publishFashion(page, title, ['PICKUP']);

  // Elden teslimli satış: ödeme, satıcının kodu, tamamlandı.
  const shopper = await orderBuyer(browser);
  await shopper.goto(listingUrl);
  await shopper.getByTestId('safe-pay').click();
  await shopper.getByTestId('checkout-submit').click();
  await payOnProviderPage(shopper, /1\.250,50/);
  await page.goto(`${WEB.TR}/tr/hesabim/siparisler`);
  await page.getByTestId('orders-tab-seller').click();
  await page.getByTestId('order-row').filter({ hasText: title }).click();
  const pin = (await page.getByTestId('handover-pin').textContent())?.trim() ?? '';
  await shopper.reload();
  await shopper.getByTestId('handover-input').fill(pin);
  await shopper.getByTestId('handover-submit').click();
  await expect(shopper.getByTestId('order-status')).toHaveText(t('orders.status.COMPLETED'));
  await shopper.context().close();

  // İlk para çekme incelemeye düşer.
  const wallet = `${WEB.TR}/tr/hesabim/cuzdan`;
  await page.goto(wallet);
  // Aylık komisyon faturaları bölümü (Faz 8d); ilk ayda henüz fatura yok.
  await expect(page.getByRole('heading', { name: tw('invoices.title') })).toBeVisible();
  await page.getByTestId('withdraw-submit').click();
  await expect(page.getByTestId('withdrawal-row').first()).toContainText(
    tw('withdrawals.status.REVIEW'),
  );

  // Finans: pano ve bekleyen işler.
  const admin = await adminSession(browser, 'FINANCE');
  await admin.getByRole('link', { name: ta('nav.finance'), exact: true }).click();
  await expect(admin.getByRole('heading', { name: ta('finance.title') })).toBeVisible();
  await expect(admin.getByTestId('total-collections')).toBeVisible();
  await expect(admin.getByTestId('chart-collections')).toBeVisible();
  await admin.getByTestId('alert-withdrawalsInReview').click();

  const item = admin.getByTestId('withdrawal-item').filter({ hasText: sellerName });
  await showOnQueue(admin, item);
  await expect(item).toContainText(ta('finance.withdrawals.status.REVIEW'));
  await expect(item).toContainText('1.187,97');
  const reject = item.getByTestId('form-withdrawalReject');
  await reject.getByRole('button', { name: ta('finance.forms.withdrawalReject.submit') }).click();
  await expect(reject.getByRole('alert').first()).toBeVisible();
  await reject
    .getByLabel(ta('finance.forms.withdrawalReject.note'))
    .fill('IBAN sahibi adı hesap adıyla uyuşmuyor.');
  await reject.getByRole('button', { name: ta('finance.forms.withdrawalReject.submit') }).click();
  await expect(item).toHaveCount(0);

  // Satıcı: talep reddedildi, tutar yeniden çekilebilir; yeni talep.
  await page.reload();
  await expect(page.getByTestId('withdrawal-row').first()).toContainText(
    tw('withdrawals.status.REJECTED'),
  );
  await expect(page.getByTestId('wallet-available')).toHaveText(/1\.187,97/);
  await page.getByTestId('withdraw-submit').click();
  await expect(page.getByTestId('withdrawal-row').first()).toContainText(
    tw('withdrawals.status.REVIEW'),
  );

  // Finans onaylar: talep incelemeden çıkar, ödeme kuruluşa gider.
  await showOnQueue(admin, item);
  await item.getByTestId('withdrawal-approve').getByRole('button').click();
  await expect(item).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('withdrawal-row').first()).toContainText(
    new RegExp(`${tw('withdrawals.status.PENDING')}|${tw('withdrawals.status.PAID')}`),
  );

  // Kuruluş komutları ve mutabakat sayfaları.
  await admin.getByRole('link', { name: ta('nav.paymentCommands'), exact: true }).click();
  await expect(admin.getByRole('heading', { name: ta('finance.commands.title') })).toBeVisible();
  await admin.getByRole('link', { name: ta('nav.reconciliation'), exact: true }).click();
  await expect(
    admin.getByRole('heading', { name: ta('finance.reconciliation.title') }),
  ).toBeVisible();
});

/**
 * Faz 8c (ADR-0054): finans görevlisi komisyon raporu ister; dosya arka plan işinde üretilir,
 * liste kendini yeniler ve hazır olunca kısa ömürlü bağlantıyla xlsx indirilir. TR'de DAC7
 * seçeneği yoktur.
 */
test('TR: komisyon raporu kuyruğa alınır ve xlsx indirilir', async ({ browser }) => {
  test.setTimeout(180_000);
  const admin = await adminSession(browser, 'FINANCE');
  await admin.getByRole('link', { name: ta('nav.financeReports'), exact: true }).click();
  await expect(
    admin.getByRole('heading', { level: 1, name: ta('financeReports.title') }),
  ).toBeVisible();

  const form = admin.getByTestId('report-form');
  const kind = form.getByLabel(ta('financeReports.request.kind'));
  await expect(kind.locator('option')).toHaveText([
    ta('financeReports.kind.COMMISSION'),
    ta('financeReports.kind.SETTLEMENT'),
    ta('financeReports.kind.ADS'),
  ]);
  await form.getByRole('button', { name: ta('financeReports.request.submit') }).click();
  await expect(form.getByText(ta('financeReports.done.requested'))).toBeVisible();

  const item = admin.getByTestId('report-item').first();
  await expect(item).toContainText(ta('financeReports.kind.COMMISSION'));
  await expect(item.getByTestId('report-status')).toHaveText(ta('financeReports.status.DONE'), {
    timeout: 60_000,
  });
  const download = admin.waitForEvent('download');
  await item.getByTestId('report-download').getByRole('button').click();
  expect((await download).suggestedFilename()).toMatch(/^argus-tr-commission-.*\.xlsx$/);
});

/**
 * Faz 8d (ADR-0055): finans görevlisi Faturalar sayfasında önceki ayı elle çalıştırır (faturası
 * olan satıcı atlanır), durum süzgeci çalışır. Kesim ve PDF entegrasyon testinde doğrulanır:
 * defter değiştirilemez olduğundan geçmiş aya E2E'de satış yazılamaz.
 */
test('TR: fatura dönemi elle çalıştırılır ve liste süzülür', async ({ browser }) => {
  test.setTimeout(120_000);
  const admin = await adminSession(browser, 'FINANCE');
  await admin.getByRole('link', { name: ta('nav.invoices'), exact: true }).click();
  await expect(admin.getByRole('heading', { level: 1, name: ta('invoices.title') })).toBeVisible();
  const form = admin.getByTestId('invoice-run');
  await expect(form.getByLabel(ta('invoices.run.period'))).toHaveValue(/^\d{4}-\d{2}$/);
  await form.getByRole('button', { name: ta('invoices.run.submit') }).click();
  await expect(form.getByRole('status')).toBeVisible();
  await admin.getByRole('link', { name: ta('invoices.status.FAILED'), exact: true }).click();
  await expect(admin).toHaveURL(/status=FAILED/);
  await expect(
    admin.getByRole('link', { name: ta('invoices.status.FAILED'), exact: true }),
  ).toHaveAttribute('aria-current', 'page');
});
