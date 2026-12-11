import { expect, test } from '@playwright/test';
import {
  adminSession,
  messages,
  PASSWORD,
  prepareSeller,
  publishFashion,
  randomDigits,
  registerAndLogin,
  uniqueEmail,
  untilIndexed,
  verifyPhone,
  WEB,
} from './support';

/**
 * Faz 8e (ADR-0056): satıcı ilanını "Üst sıra" ve "Acil" ile kartla öne çıkarır (geliştirme
 * ödeme sayfası). İlan arama sonuçlarının üstündeki öne çıkanlar bandında, "Acil" etiketiyle
 * görünür; finans görevlisi satışı doping satışları ekranında görür.
 */

const t = messages('tr');
const ta = messages('tr', 'admin');

test('TR: kartla doping, öne çıkanlar bandı ve finans ekranı', async ({ page, browser }) => {
  test.setTimeout(240_000);
  await registerAndLogin(page, WEB.TR, 'tr', {
    email: uniqueEmail('e2e-doping'),
    password: PASSWORD,
    displayName: `Doping Satıcı ${randomDigits(6)}`,
  });
  const subscriber = `532${randomDigits(7)}`;
  await verifyPhone(page, 'tr', `0${subscriber}`, `+90${subscriber}`);
  await prepareSeller(page, { first: 'Deniz', last: 'Kaya' });
  const title = `Mor ceket ${randomDigits(5)}`;
  await publishFashion(page, title, ['SHIPPING']);

  // İlanlarım → Öne çıkar.
  await page.goto(`${WEB.TR}/tr/hesabim/ilanlar`);
  const row = page.getByRole('listitem').filter({ hasText: title });
  await row.getByTestId('listing-promote-link').click();
  await expect(page.getByRole('heading', { level: 2, name: t('promote.title') })).toBeVisible();
  await page.getByTestId('promote-check-TOP').check();
  await page.getByTestId('promote-check-URGENT').check();
  await expect(page.getByTestId('promote-total')).toContainText('278,00');
  await page.getByTestId('promote-method-CARD').check();
  await page.getByTestId('promote-submit').click();

  // Ödeme kuruluşunun (geliştirme) sayfası → öne çıkarma sayfasına dönüş.
  await expect(page.getByTestId('dev-payment')).toBeVisible();
  await expect(page.getByTestId('dev-payment-amount')).toHaveText(/278,00/);
  await page.getByTestId('dev-pay-success').click();
  await expect(page.getByTestId('promote-result')).toHaveText(t('promote.paid'));
  await expect(page.getByTestId('promote-purchase').first()).toHaveAttribute('data-status', 'PAID');
  await expect(page.getByTestId('promote-TOP').getByTestId('promote-active-until')).toBeVisible();

  // Arama: öne çıkanlar bandı ve "Acil" etiketi.
  await page.goto(`${WEB.TR}/tr/arama?q=${encodeURIComponent(title)}`);
  const band = page.getByTestId('search-promoted');
  await untilIndexed(page, () => band.getByText(title));
  await expect(band.getByRole('heading', { name: t('search.promoted.title') })).toBeVisible();
  await expect(band.getByTestId('listing-card-urgent').first()).toHaveText(t('listing.urgent'));

  // Finans: doping satışları.
  const admin = await adminSession(browser, 'FINANCE');
  await admin.getByRole('link', { name: ta('nav.promotions'), exact: true }).click();
  await expect(
    admin.getByRole('heading', { level: 1, name: ta('promotions.title') }),
  ).toBeVisible();
  await expect(admin.getByTestId('promotion-list').getByText(title)).toBeVisible();
});
