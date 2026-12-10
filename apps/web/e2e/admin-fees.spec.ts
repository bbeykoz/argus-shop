import { expect, test } from '@playwright/test';
import {
  ADMIN,
  enableTwoFactor,
  grantRole,
  messages,
  registerAndLogin,
  totp,
  uniqueEmail,
  WEB,
} from './support';

const PASSWORD = 'E2e-Test-Parola-2026';
const ta = messages('tr', 'admin');
const KEY = 'digital.gameAccount';

test('TR: yönetici aracılı hesap devri komisyonunu değiştirir, geçmişte görür, geri alır', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const email = uniqueEmail('e2e-komisyon');
  await registerAndLogin(page, WEB.TR, 'tr', { email, password: PASSWORD, displayName: 'Ece' });
  const secret = await enableTwoFactor(page, 'tr');
  grantRole(email, 'ADMIN', 'TR');

  const context = await browser.newContext();
  const admin = await context.newPage();
  await admin.goto(`${ADMIN}/tr`);
  await admin.getByLabel(ta('login.email'), { exact: true }).fill(email);
  await admin.getByLabel(ta('login.password'), { exact: true }).fill(PASSWORD);
  await admin.getByRole('button', { name: ta('login.submit') }).click();
  await admin.getByLabel(ta('login.code'), { exact: true }).fill(totp(secret, Date.now() + 30_000));
  await admin.getByRole('button', { name: ta('login.verify') }).click();
  await expect(admin).toHaveURL(`${ADMIN}/tr/tr`);

  await admin
    .getByRole('navigation', { name: ta('nav.label') })
    .getByRole('link', { name: ta('nav.fees') })
    .click();
  await expect(admin.getByRole('heading', { level: 1, name: ta('fees.title') })).toBeVisible();
  const row = admin
    .getByTestId('fee-row')
    .filter({ hasText: KEY })
    .filter({ hasText: ta('fees.modes.mediated') });
  await expect(row).toContainText(ta('fees.source.config'));

  // Yeni istisna: aracılı hesap devri %12,5.
  const form = admin.getByTestId('fee-form-new');
  await form.getByLabel(ta('fees.categoryKey'), { exact: true }).fill(KEY);
  await form.getByLabel(ta('fees.mediatedLabel')).check();
  await form.getByLabel(ta('fees.fields.sellerCommissionBps'), { exact: true }).fill('12,5');
  await form.getByRole('button', { name: ta('fees.save') }).click();
  await expect(form.getByText(ta('fees.saved'))).toBeVisible();
  await expect(row).toContainText(ta('fees.source.panel'));
  await expect(row).toContainText('12,5');
  await expect(admin.getByTestId('fees-history')).toContainText(ta('fees.historyActions.saved'));

  // Geçersiz değer: alan hatası, kayıt yok.
  await form.getByLabel(ta('fees.categoryKey'), { exact: true }).fill(KEY);
  await form.getByLabel(ta('fees.fields.sellerCommissionBps'), { exact: true }).fill('abc');
  await form.getByRole('button', { name: ta('fees.save') }).click();
  await expect(form.getByText(ta('fees.invalid'))).toBeVisible();

  // Geri al: yapılandırmadaki değere döner.
  await row.getByText(ta('fees.edit')).click();
  await row.getByRole('button', { name: ta('fees.remove') }).click();
  await expect(row).toContainText(ta('fees.source.config'));
  await expect(admin.getByTestId('fees-history')).toContainText(ta('fees.historyActions.deleted'));
  await context.close();
});
