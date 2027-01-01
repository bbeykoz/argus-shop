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
 * Faz 4 kabul kriterleri (ADR-0024–0027): iki kullanıcı arasında gerçek zamanlı ileti, IBAN
 * içeren iletide uyarı bandı, teklif kabulünden ödeme sayfasına geçiş.
 */
test('BG: sohbet, gerçek zamanlı ileti, IBAN uyarısı, teklif → ödeme', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const t = messages('bg');
  const tm = (key: string) => t(`messages.${key}`);
  const title = `Valorant код ${randomDigits(5)}`;
  const listingUrl = await publishEpin(page, title);

  // Alıcı: kayıt, telefon, ilan sayfasından ilk ileti.
  const buyerContext = await browser.newContext();
  const buyer = await buyerContext.newPage();
  await registerAndLogin(buyer, WEB.BG, 'bg', {
    email: uniqueEmail('e2e-alici-bg'),
    password: PASSWORD,
    displayName: 'Мария',
  });
  const subscriber = `89${randomDigits(7)}`;
  await verifyPhone(buyer, 'bg', `0${subscriber}`, `+359${subscriber}`);
  await buyer.goto(listingUrl);
  // Telefonda hazır sorular kendi içinde kayar, sayfayı genişletmez.
  await buyer.setViewportSize({ width: 390, height: 844 });
  await expect(
    buyer.getByTestId('contact-seller').getByTestId('quick-reply').first(),
  ).toBeVisible();
  expect(
    await buyer.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  await buyer.setViewportSize({ width: 1280, height: 720 });
  await buyer
    .getByTestId('contact-seller')
    .getByRole('button', { name: tm('contactSend') })
    .click();
  await expect(buyer.getByTestId('conversation-thread')).toBeVisible();
  await expect(buyer.getByTestId('message')).toHaveCount(1);
  // Eylem sonrası yönlendirmede de sayfa bu marketin: ilan "başka ülkede" değil.
  await expect(buyer.getByTestId('inbox-item').filter({ hasText: title })).not.toContainText(
    tm('otherMarket'),
  );
  // Yanıtı ilanda yazan soru satıcıya gitmez (ADR-0142).
  await buyer
    .getByTestId('quick-reply')
    .filter({ hasText: tm('quick.safePay') })
    .click();
  await expect(buyer.getByTestId('quick-known')).toContainText(tm('known.safePay'));
  await expect(buyer.getByTestId('message')).toHaveCount(1);

  // Satıcı: başlıktaki rozet, gelen kutusu, sohbet.
  await page.goto(`${WEB.BG}/bg`);
  await expect(page.getByTestId('nav-unread')).toHaveText(/1/);
  await page.getByTestId('nav-messages').click();
  await page.getByTestId('inbox-item').filter({ hasText: title }).click();
  await expect(page.getByTestId('conversation-thread')).toBeVisible();
  await expect(page.getByTestId('presence')).toHaveText(tm('online'));
  await expect(page.getByTestId('quick-reply').first()).toHaveText(tm('quick.stillAvailable'));
  await expect(page.getByTestId('quick-reply').nth(1)).toHaveText(tm('quick.sold'));
  // Geniş ekranda liste sohbetin solunda durur; telefonda yalnızca sohbet görünür.
  const row = page.getByTestId('inbox-item').filter({ hasText: title });
  await expect(row).toBeVisible();
  const [list, thread] = await Promise.all([
    row.boundingBox(),
    page.getByTestId('conversation-thread').boundingBox(),
  ]);
  expect(thread!.x).toBeGreaterThan(list!.x + list!.width);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(row).toBeHidden();
  await expect(page.getByTestId('conversation-thread')).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 720 });

  // Gerçek zamanlı: alıcının iletisi satıcıya 1 sn içinde; IBAN uyarı bandıyla.
  await buyer
    .getByTestId('message-input')
    .fill('Ще платя по банков път: BG80 BNBG 9661 1020 3456 78');
  await buyer.getByTestId('message-send').click();
  await expect(buyer.getByTestId('message')).toHaveCount(2);
  const incoming = page.getByTestId('message').filter({ hasText: 'BG80 BNBG' });
  await expect(incoming).toBeVisible({ timeout: 1_000 });
  await expect(incoming.getByTestId('warning-band')).toContainText(
    messages('bg', 'messaging')('warnings.iban'),
  );
  // Okundu: satıcı ekrandayken alıcının iletisi "Видяно" olur.
  await expect(buyer.getByText(tm('seen'))).toBeVisible();

  // Teklif: alıcı verir, satıcı kabul eder, alıcı ödeme sayfasına gider.
  await buyer.getByTestId('offer-open').click();
  await buyer.getByLabel(tm('offerAmount'), { exact: true }).fill('10,00');
  await buyer
    .getByTestId('offer-form')
    .getByRole('button', { name: tm('offerSubmit') })
    .click();
  const offer = page.getByTestId('offer-card');
  await expect(offer).toHaveAttribute('data-status', 'PENDING');
  await page.getByTestId('offer-accept').click();
  await expect(buyer.getByTestId('offer-checkout').first()).toBeVisible();
  await buyer.getByTestId('offer-checkout').first().click();
  await expect(buyer.getByTestId('checkout')).toBeVisible();
  await expect(buyer.getByTestId('checkout-amount')).toHaveText(/10,00\s€/);
  // Güvenli Öde satın alma sayfasına gider; satıcı kod yüklemediği için stok yok (Faz 6).
  await buyer.getByTestId('checkout-pay').click();
  await expect(buyer.getByTestId('buy-error')).toHaveText(
    messages('bg', 'digital')('errors.outOfStock'),
  );
  await buyerContext.close();
});
