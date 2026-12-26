import { expect, test, type Page } from '@playwright/test';
import {
  accountNav,
  blockPng,
  messages,
  orderBuyer,
  orderSeller,
  payOnProviderPage,
  randomDigits,
  randomTckn,
  randomIban,
  WEB,
} from './support';

/**
 * Faz 8h (ADR-0060): araç kaporası. Satıcı sihirbazda kaporayı girer (fiyata göre sınır), alıcı
 * kimlik doğrulamasından sonra kapora + hizmet bedeli öder, satıcı noter randevusunu girer,
 * alıcı randevuyu görür ve satıştan vazgeçer (kapora satıcıya geçer).
 */

const t = messages('tr');
const to = (key: string) => t(`orders.${key}`);
const DAY = 86_400_000;

/** `datetime-local` değeri, İstanbul saatiyle. */
function istanbulLocal(at: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Europe/Istanbul',
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** Kapora ilanı: Renault Clio, 925.000 ₺; kapora 20.000 ₺ (sınır %1–%10). */
async function publishCar(page: Page, title: string): Promise<string> {
  const tListing = messages('tr', 'listing');
  await page.getByTestId('nav-post-listing').click();
  const levels = page.getByTestId('category-level');
  await levels.getByRole('button', { name: 'Vasıta', exact: true }).click();
  await levels.getByRole('button', { name: 'Otomobil', exact: true }).click();
  await page.getByLabel(t('wizard.details.titleLabel'), { exact: true }).fill(title);
  await page
    .getByLabel(t('wizard.details.descriptionLabel'), { exact: true })
    .fill('Bakımları yetkili serviste yapıldı, değişen parça yok. Noterde devir.');
  await page.getByLabel('Marka', { exact: true }).selectOption({ label: 'Renault' });
  const series = page.getByLabel('Seri', { exact: true });
  await expect(series.locator('option', { hasText: /^Clio$/ })).toHaveCount(1);
  await series.selectOption({ label: 'Clio' });
  await page.getByLabel('Yıl', { exact: true }).fill('2019');
  await page.getByLabel('Kilometre', { exact: true }).fill('84.500');
  await page.getByLabel('Yakıt', { exact: true }).selectOption({ label: 'Dizel' });
  await page.getByLabel('Vites', { exact: true }).selectOption({ label: 'Manuel' });
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=photos/);
  await page
    .getByTestId('photo-input')
    .setInputFiles({ name: 'clio.png', mimeType: 'image/png', buffer: blockPng() });
  await expect(page.getByTestId('photo-item')).toHaveAttribute('data-status', 'READY', {
    timeout: 30_000,
  });
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=price/);
  await page.getByLabel(t('wizard.price.label'), { exact: true }).fill('925.000');
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=location/);
  await page
    .getByLabel(t('wizard.location.levels.TR.1'), { exact: true })
    .selectOption({ label: 'İstanbul' });
  const district = page.getByLabel(t('wizard.location.levels.TR.2'), { exact: true });
  await expect(district.locator('option', { hasText: 'Kadıköy' })).toHaveCount(1);
  await district.selectOption({ label: 'Kadıköy' });
  await page.getByTestId('step-next').click();

  // Teslimat: araçta Güvenli Öde kaporadır; tutar fiyata göre sınırlı.
  await expect(page).toHaveURL(/step=delivery/);
  await page.getByLabel(tListing('delivery.PICKUP'), { exact: true }).check();
  await expect(page.getByTestId('deposit-card')).toBeVisible();
  await page.getByTestId('safe-payment').check();
  const amount = page.getByLabel(t('wizard.delivery.deposit.label'), { exact: true });
  await amount.fill('5.000');
  await page.getByTestId('step-next').click();
  await expect(page.getByTestId('deposit-card')).toContainText('9.250,00');
  await expect(page).toHaveURL(/step=delivery/);
  await amount.fill('20.000');
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=preview/);
  await page.getByTestId('publish').click();
  await expect(page.getByTestId('published-notice')).toBeVisible();
  await page.getByTestId('my-listings').getByRole('link', { name: title }).click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  return page.url();
}

/** Alıcı KYC 2'ye çıkar (kimlik + IBAN); Doğrulama sayfasında başlar. */
async function verifyIdentity(page: Page) {
  await expect(accountNav(page, 'tr', 'verification')).toHaveAttribute('aria-current', 'page');
  await page
    .getByLabel(t('verification.identity.nationalId.TCKN'), { exact: true })
    .fill(randomTckn());
  await page.getByLabel(t('verification.identity.firstName'), { exact: true }).fill('Mehmet');
  await page.getByLabel(t('verification.identity.lastName'), { exact: true }).fill('Demir');
  await page.getByLabel(t('verification.identity.birthDate'), { exact: true }).fill('1988-03-02');
  await page.getByRole('button', { name: t('verification.identity.submit') }).click();
  await expect(page.getByText(t('verification.identity.verified')).first()).toBeVisible();
  await page.getByLabel(t('verification.bank.iban'), { exact: true }).fill(randomIban('TR'));
  await page.getByLabel(t('verification.bank.holder'), { exact: true }).fill('Mehmet Demir');
  await page.getByRole('button', { name: t('verification.bank.add') }).click();
  await expect(page.getByTestId('bank-accounts').locator('li')).toHaveCount(1);
}

test('TR: araç kaporası → randevu → alıcı vazgeçer, kapora satıcıya', async ({ page, browser }) => {
  test.setTimeout(300_000);
  await orderSeller(page);
  const title = `Kaporalı Renault Clio ${randomDigits(5)}`;
  const listingUrl = await publishCar(page, title);

  // Alıcı: düğme kapora tutarıyla; kimlik doğrulanmadan ödeme sayfası doğrulama ister.
  const shopper = await orderBuyer(browser);
  await shopper.goto(listingUrl);
  await expect(shopper.getByTestId('safe-pay')).toContainText('20.000,00');
  await expect(shopper.getByTestId('deposit-note')).toBeVisible();
  await shopper.getByTestId('safe-pay').click();
  await expect(shopper.getByTestId('buy-error')).toBeVisible();
  await shopper
    .getByTestId('buy-error')
    .getByRole('link', { name: to('checkout.verify') })
    .click();
  await verifyIdentity(shopper);
  await shopper.goto(listingUrl);
  await shopper.getByTestId('safe-pay').click();
  await expect(shopper.getByTestId('checkout-deposit')).toBeVisible();
  await expect(shopper.getByTestId('checkout-address')).toHaveCount(0);
  await expect(shopper.getByTestId('checkout-total')).toHaveText(/20\.250,00/);
  await shopper.getByTestId('checkout-submit').click();
  await payOnProviderPage(shopper, /20\.250,00/);
  await expect(shopper.getByTestId('appointment-card')).toContainText(
    to('appointment.pending.buyer'),
  );
  await expect(shopper.getByTestId('order-deadline')).toBeVisible();
  // Alıcı iptal edemez; yalnızca vazgeçer.
  await expect(shopper.getByTestId('order-cancel')).toHaveCount(0);
  const orderUrl = shopper.url();

  // Satıcı: randevuyu girer (noter, iki gün sonra).
  await page.goto(`${WEB.TR}/tr/hesabim/siparisler`);
  await page.getByTestId('orders-tab-seller').click();
  await page.getByTestId('order-row').filter({ hasText: title }).click();
  await expect(page.getByTestId('appointment-form')).toBeVisible();
  await page
    .getByLabel(to('appointment.kind'), { exact: true })
    .selectOption({ label: to('appointment.kinds.NOTARY') });
  await page
    .getByLabel(to('appointment.at'), { exact: true })
    .fill(istanbulLocal(new Date(Date.now() + 2 * DAY)));
  await page
    .getByLabel(to('appointment.note'), { exact: true })
    .fill('Kadıköy 5. Noterliği, Söğütlüçeşme Cad.');
  await page.getByTestId('appointment-submit').click();
  await expect(page.getByTestId('appointment-note')).toHaveText(
    'Kadıköy 5. Noterliği, Söğütlüçeşme Cad.',
  );
  await expect(page.getByTestId('appointment-form')).toContainText(to('appointment.changeTitle'));

  // Alıcı: randevuyu görür, satıştan vazgeçer (onaylı); kapora satıcıya geçer.
  await shopper.goto(orderUrl);
  await expect(shopper.getByTestId('appointment-kind')).toHaveText(to('appointment.kinds.NOTARY'));
  await shopper.getByTestId('order-forfeit').click();
  await expect(shopper.getByText(to('confirm.forfeit'))).toBeVisible();
  await shopper.getByTestId('order-forfeit-confirm').click();
  await expect(shopper.getByTestId('order-status')).toHaveText(to('status.COMPLETED'));

  // İlan yeniden yayında (satış olmadı).
  await shopper.goto(listingUrl);
  await expect(shopper.getByTestId('safe-pay')).toBeVisible();
});
