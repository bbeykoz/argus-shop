import { expect, test } from '@playwright/test';
import {
  messages,
  PASSWORD,
  publishEpin,
  randomDigits,
  registerAndLogin,
  uniqueEmail,
  verifyPhone,
  WEB,
} from './support';

/**
 * Faz 4e (ADR-0028): teklif bildirimi satıcının zilinde gerçek zamanlı görünür, bildirim
 * sohbete götürür ve okunur; kanal tercihi kaydedilir, güvenlik e-postası kapatılamaz.
 */
test('BG: zil, bildirim listesi ve kanal tercihleri', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const tm = (key: string) => messages('bg')(`messages.${key}`);
  const tn = messages('bg', 'notifications');
  const title = `Steam карта ${randomDigits(5)}`;
  const listingUrl = await publishEpin(page, title);

  const buyerContext = await browser.newContext();
  const buyer = await buyerContext.newPage();
  await registerAndLogin(buyer, WEB.BG, 'bg', {
    email: uniqueEmail('e2e-bildirim-bg'),
    password: PASSWORD,
    displayName: 'Петър',
  });
  const subscriber = `88${randomDigits(7)}`;
  await verifyPhone(buyer, 'bg', `0${subscriber}`, `+359${subscriber}`);
  await buyer.goto(listingUrl);
  await buyer
    .getByTestId('contact-seller')
    .getByRole('button', { name: tm('contactSend') })
    .click();
  await expect(buyer.getByTestId('conversation-thread')).toBeVisible();

  // Satıcı ana sayfada: zil boş. Alıcı teklif verir, rozet yenilemeden gelir.
  await page.goto(`${WEB.BG}/bg`);
  await expect(page.getByTestId('nav-notifications')).toBeVisible();
  await expect(page.getByTestId('nav-notification-unread')).toHaveCount(0);
  await buyer.getByTestId('offer-open').click();
  await buyer.getByLabel(tm('offerAmount'), { exact: true }).fill('12,50');
  await buyer
    .getByTestId('offer-form')
    .getByRole('button', { name: tm('offerSubmit') })
    .click();
  await expect(page.getByTestId('nav-notification-unread')).toHaveText('1', { timeout: 5_000 });

  // Bildirim listesi: metin satıcının dilinde, tutar biçimli; tıklayınca sohbete gider.
  await page.getByTestId('nav-notifications').click();
  const item = page.getByTestId('notification').filter({ hasText: title });
  await expect(item).toHaveAttribute('data-type', 'offerReceived');
  await expect(item).toContainText(tn('types.offerReceived.title'));
  await expect(item).toContainText(/Петър предложи 12,50\s€/);
  await item.click();
  await expect(page.getByTestId('conversation-thread')).toBeVisible();
  await expect(page.getByTestId('offer-card')).toHaveAttribute('data-status', 'PENDING');
  await expect(page.getByTestId('nav-notification-unread')).toHaveCount(0);

  // Tercihler: teklif e-postası kapatılır ve kalıcıdır; güvenlik e-postası kilitli.
  await page.goto(`${WEB.BG}/bg/profil/izvestiya`);
  const offersEmail = page.getByTestId('pref-offers-email');
  await expect(offersEmail).toBeChecked();
  await offersEmail.uncheck();
  await expect(page.getByRole('status')).toHaveText(tn('settings.saved'));
  await page.reload();
  await expect(page.getByTestId('pref-offers-email')).not.toBeChecked();
  await expect(page.getByTestId('pref-security-email')).toBeDisabled();
  await expect(page.getByTestId('pref-security-email')).toBeChecked();
  await buyerContext.close();
});
