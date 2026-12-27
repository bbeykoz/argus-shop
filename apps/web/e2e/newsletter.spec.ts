import { expect, test } from '@playwright/test';
import { adminSession, messages, WEB } from './support';

/** Rakip 3a (ADR-0122): panelde bülten önizlemesi ve sitede bültenden çıkış sayfası. */
const t = messages('tr');
const ta = messages('tr', 'admin');

test('TR: yönetici bülteni önizler ve kendine deneme gönderir', async ({ browser }) => {
  test.setTimeout(180_000);
  const admin = await adminSession(browser, 'ADMIN');
  await admin
    .getByRole('navigation', { name: ta('nav.label') })
    .getByRole('link', { name: ta('nav.newsletter'), exact: true })
    .click();
  await expect(
    admin.getByRole('heading', { level: 1, name: ta('newsletter.title') }),
  ).toBeVisible();
  await expect(
    admin.frameLocator('[data-testid="newsletter-frame"]').getByRole('link', { name: 'Argus' }),
  ).not.toHaveCount(0);
  await admin.getByTestId('newsletter-test').getByRole('button').click();
  await expect(admin.getByText(ta('newsletter.testSent'))).toBeVisible();
});

test('TR: çıkış sayfası eksik ve bozuk bağlantıyı söyler', async ({ page }) => {
  await page.goto(`${WEB.TR}/tr/bulten-iptal`);
  await expect(page.getByText(t('newsletter.missing'))).toBeVisible();

  // E-posta uygulamasının adresini tarayıcıda açan da aynı sayfaya gelir.
  await page.goto(`${WEB.TR}/api/newsletter/unsubscribe?token=tr.bozuk-anahtar`);
  await expect(page).toHaveURL(`${WEB.TR}/tr/bulten-iptal`);
  const form = page.getByTestId('newsletter-unsubscribe');
  await form.getByRole('button', { name: t('newsletter.submit') }).click();
  await expect(form.getByRole('alert')).toBeVisible();
});
