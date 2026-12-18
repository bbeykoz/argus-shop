import { expect, test } from '@playwright/test';
import { ADMIN, adminSession, messages, registerAndLogin, uniqueEmail, WEB } from './support';

/**
 * Yeniden onay (Faz 9a, ADR-0066). Yeniden onaylı sözleşme sürümü o ana kadar kayıt olan herkesi
 * bekletir; bu yüzden bu dosya ayrı projede, diğer tüm testlerden sonra koşar
 * (`playwright.config.ts`). Metin değişmez: güncel metin yalnızca bir değişiklik özetiyle
 * yeniden yayımlanır.
 */
const t = messages('tr');
const ta = messages('tr', 'admin');
const tLegal = messages('tr', 'legal');

test('TR: yönetici yeniden onaylı sözleşme yayımlar; kullanıcı bantla kabul eder', async ({
  page,
  browser,
}) => {
  await registerAndLogin(page, WEB.TR, 'tr', {
    email: uniqueEmail('e2e-onay'),
    password: 'E2e-Test-Parola-2026',
    displayName: 'Deniz',
  });
  await expect(page.getByTestId('legal-reconsent')).toHaveCount(0);

  const admin = await adminSession(browser, 'ADMIN');
  await admin.goto(`${ADMIN}/tr/tr/legal`);
  await admin.getByTestId('legal-row-terms').getByRole('link').click();
  await expect(admin.getByRole('heading', { level: 1 })).toHaveText(tLegal('types.TERMS'));
  const form = admin.getByTestId('legal-publish');
  const text = form.getByTestId('legal-text-tr');
  // Alanlar güncel metinle dolu gelir.
  await expect(text.getByLabel(ta('legal.fields.title'), { exact: true })).not.toHaveValue('');
  const summary = `E2E özet ${Date.now()}`;
  await text.getByLabel(ta('legal.fields.changeSummary'), { exact: true }).fill(summary);
  await form
    .getByRole('checkbox', { name: new RegExp(ta('legal.fields.requiresReconsent')) })
    .check();
  await form.getByRole('button', { name: ta('legal.preview') }).click();
  await expect(form.getByTestId('legal-preview-tr').getByRole('heading').first()).toBeVisible();
  await form.getByRole('button', { name: ta('legal.publish') }).click();
  await expect(admin.getByTestId('legal-history')).toContainText(summary);
  await expect(
    admin.getByTestId('legal-history').getByText(ta('legal.reconsentBadge')).first(),
  ).toBeVisible();

  // Kullanıcı: kapatılamayan bant, metin bağlantısı ve kabul.
  await page.goto(`${WEB.TR}/tr`);
  const banner = page.getByTestId('legal-reconsent');
  await expect(banner).toContainText(t('legal.reconsent.title'));
  await banner.getByRole('link', { name: t('legal.reconsent.read') }).click();
  await expect(page).toHaveURL(`${WEB.TR}/tr/yasal/terms`);
  await expect(page.getByTestId('legal-versions')).toContainText(summary);
  await page
    .getByTestId('legal-reconsent')
    .getByRole('button', { name: t('legal.reconsent.accept') })
    .click();
  await expect(page.getByTestId('legal-reconsent')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('legal-reconsent')).toHaveCount(0);
});
