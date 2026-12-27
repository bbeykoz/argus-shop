import { expect, test, type Page } from '@playwright/test';
import { messages, PASSWORD, registerAndLogin, uniqueEmail, WEB } from './support';

/** Rakip 3a (ADR-0121): Google / Apple ile üyelik, giriş ve var olan hesaba bağlama. */
const t = messages('tr');

async function throughProvider(page: Page, provider: 'google' | 'apple', email: string) {
  await page.goto(`${WEB.TR}/tr/giris`);
  await page.getByTestId(`social-${provider}`).click();
  await expect(page.getByTestId('dev-social')).toBeVisible();
  await page.getByLabel(t('auth.social.dev.email')).fill(email);
  await page.getByLabel(t('auth.social.dev.name')).fill('Ece Yılmaz');
  await page.getByRole('button', { name: t('auth.social.dev.submit') }).click();
}

test('TR: Google ile üye olur, çıkınca şifresiz yeniden girer', async ({ browser }) => {
  test.setTimeout(120_000);
  const email = uniqueEmail('e2e-google');
  const page = await (await browser.newContext()).newPage();
  await throughProvider(page, 'google', email);
  await expect(page).toHaveURL(`${WEB.TR}/tr/kayit?step=social`);
  await expect(page.getByLabel(t('auth.register.displayName'), { exact: true })).toHaveValue(
    'Ece Yılmaz',
  );
  await page.locator('input[name="acceptTerms"]').check();
  await page.getByRole('button', { name: t('auth.social.signup.submit') }).click();
  await expect(page).toHaveURL(`${WEB.TR}/tr/hesabim`);

  // Şifresi olmayan hesap güvenlik sayfasında bunu görür.
  await page.goto(`${WEB.TR}/tr/hesabim/guvenlik`);
  await expect(page.getByTestId('social-accounts')).toContainText(t('security.socialLinked'));
  await expect(page.getByText(t('security.passwordMissing'))).toBeVisible();

  const other = await (await browser.newContext()).newPage();
  await throughProvider(other, 'google', email);
  await expect(other).toHaveURL(`${WEB.TR}/tr/hesabim`);
});

test('TR: aynı e-postalı üyeliğe şifreyle bağlanır; vazgeçen giriş sayfasına döner', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const email = uniqueEmail('e2e-apple');
  const member = await (await browser.newContext()).newPage();
  await registerAndLogin(member, WEB.TR, 'tr', { email, password: PASSWORD, displayName: 'Ali' });

  const page = await (await browser.newContext()).newPage();
  await throughProvider(page, 'apple', email);
  await expect(page).toHaveURL(`${WEB.TR}/tr/giris?step=social`);
  const form = page.getByTestId('social-link');
  await form.getByLabel(t('auth.login.password'), { exact: true }).fill(PASSWORD);
  await form.getByRole('button', { name: t('auth.social.link.submit') }).click();
  await expect(page).toHaveURL(`${WEB.TR}/tr/hesabim`);

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(`${WEB.TR}/tr/giris`);
  await visitor.getByTestId('social-apple').click();
  await visitor.getByRole('link', { name: t('auth.social.cancel') }).click();
  await expect(visitor.getByTestId('social-cancelled')).toBeVisible();
});
