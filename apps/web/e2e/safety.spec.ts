import { expect, test, type Browser, type Page } from '@playwright/test';
import {
  ADMIN,
  enableTwoFactor,
  grantRole,
  messages,
  PASSWORD,
  randomDigits,
  registerAndLogin,
  totp,
  uniqueEmail,
  WEB,
} from './support';

const ta = messages('tr', 'admin');
const ts = messages('tr', 'safety');
const tm = messages('tr', 'messaging');

/** Sitede kayıt + 2FA, yönetim komutuyla RISK rolü, panelde şifre ve TOTP ile giriş. */
async function riskSession(page: Page, browser: Browser): Promise<Page> {
  const email = uniqueEmail('e2e-risk');
  await registerAndLogin(page, WEB.TR, 'tr', { email, password: PASSWORD, displayName: 'Deniz' });
  const secret = await enableTwoFactor(page, 'tr');
  grantRole(email, 'RISK', 'TR');
  const admin = await (await browser.newContext()).newPage();
  await admin.goto(`${ADMIN}/tr/login`);
  await admin.getByLabel(ta('login.email'), { exact: true }).fill(email);
  await admin.getByLabel(ta('login.password'), { exact: true }).fill(PASSWORD);
  await admin.getByRole('button', { name: ta('login.submit') }).click();
  await admin.getByLabel(ta('login.code'), { exact: true }).fill(totp(secret, Date.now() + 30_000));
  await admin.getByRole('button', { name: ta('login.verify') }).click();
  await expect(admin).toHaveURL(`${ADMIN}/tr/tr`);
  return admin;
}

test('TR: güvenli alışveriş sayfası; risk görevlisi sahte alan adını doğrular, dış bağlantı engellenir', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const fake = `argus-e2e-${randomDigits(8)}.com`;

  // Girişsiz ziyaretçi: resmî alan adları ve bildirim formu. Resmî adres bildirilemez.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(`${WEB.TR}/tr/guvenli-alisveris`);
  await expect(visitor.getByRole('heading', { level: 1, name: ts('page.title') })).toBeVisible();
  await expect(visitor.getByTestId('official-domains')).toContainText('argus.com.tr');
  await expect(visitor.getByTestId('official-domains')).toContainText('argus.bg');
  await visitor.getByLabel(ts('page.urlLabel')).fill('https://www.argus.com.tr/giris');
  await visitor.getByRole('button', { name: ts('page.submit') }).click();
  await expect(visitor.getByText(ts('errors.official'))).toBeVisible();

  // Bilinmeyen dış bağlantı uyarıyla açılabilir.
  await visitor.goto(
    `${WEB.TR}/tr/dis-baglanti?url=${encodeURIComponent(`https://${fake}/odeme`)}`,
  );
  await expect(visitor.getByRole('link', { name: tm('outbound.continue') })).toBeVisible();

  // Risk görevlisi dış ihbarı ekler ve hemen doğrular.
  const admin = await riskSession(page, browser);
  await admin
    .getByRole('navigation', { name: ta('nav.label') })
    .getByRole('link', { name: ta('nav.phishing') })
    .click();
  const form = admin.getByTestId('phishing-add');
  await form.getByLabel(ta('phishing.form.domain')).fill(`https://odeme.${fake}/kart`);
  await form.getByLabel(ta('phishing.form.note')).fill('E2E: banka ihbarı, kart sayfası kopyası.');
  await form.getByLabel(ta('phishing.form.confirm')).check();
  await form.getByRole('button', { name: ta('phishing.form.add') }).click();
  await expect(form.getByText(ta('phishing.added'))).toBeVisible();
  await admin.getByRole('link', { name: ta('phishing.tabs.CONFIRMED') }).click();
  await admin.getByTestId('phishing-queue').getByRole('link', { name: fake }).click();
  await expect(admin.getByTestId('phishing-detail')).toContainText(ta('phishing.sources.STAFF'));

  // Aynı bağlantı artık açılmaz: devam bağlantısı yok.
  await visitor.reload();
  await expect(visitor.getByTestId('outbound-blocked')).toBeVisible();
  await expect(visitor.getByRole('link', { name: tm('outbound.continue') })).toHaveCount(0);
  await visitor.getByRole('link', { name: ts('outbound.safety') }).click();
  await expect(visitor).toHaveURL(`${WEB.TR}/tr/guvenli-alisveris`);
});
