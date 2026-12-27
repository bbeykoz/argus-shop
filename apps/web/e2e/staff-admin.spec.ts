import { expect, test } from '@playwright/test';
import {
  ADMIN,
  adminLogin,
  adminSession,
  blockPng,
  enableTwoFactor,
  messages,
  orderSeller,
  PASSWORD,
  randomVkn,
  registerAndLogin,
  uniqueEmail,
  WEB,
} from './support';

/**
 * Faz 8a (ADR-0052): panelden personel rolü, kullanıcı arama/ayrıntı, denetim kaydı ve kurumsal
 * belge incelemesi (ret gerekçesi kullanıcıya, yeniden gönderim onayla seviye 3).
 */

const t = messages('tr');
const ta = messages('tr', 'admin');
const ts = messages('tr', 'staff');
const tc = messages('tr', 'common');

test('TR: yönetici kullanıcıyı bulur, finans rolü verir; finans paneline girer; denetim kaydında görünür', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const email = uniqueEmail('e2e-finans');
  const site = await (await browser.newContext()).newPage();
  await registerAndLogin(site, WEB.TR, 'tr', { email, password: PASSWORD, displayName: 'Finans' });

  const admin = await adminSession(browser, 'ADMIN');
  await admin.getByRole('link', { name: ta('nav.users') }).click();
  await admin.getByTestId('user-search').getByLabel(ta('users.search')).fill(email);
  await admin
    .getByTestId('user-search')
    .getByRole('button', { name: ta('users.submit') })
    .click();
  await expect(admin.getByTestId('user-row')).toHaveCount(1);
  await admin.getByTestId('user-row').getByRole('link', { name: 'Finans' }).click();
  await expect(admin.getByTestId('user-detail')).toBeVisible();
  // İletişim maskeli: yerel kısmın yalnızca başı görünür.
  await expect(admin.getByTestId('user-email')).toContainText('@example.com');
  await expect(admin.getByTestId('user-email')).not.toContainText(email);
  const userUrl = admin.url();

  // 2FA kapalıyken rol verilmez.
  const form = admin.getByTestId('roles-form');
  await form.getByLabel(ta('roles.FINANCE'), { exact: true }).check();
  await form.getByLabel(tc('market.TR'), { exact: true }).check();
  await form.getByRole('button', { name: ta('users.roles.submit') }).click();
  await expect(form.getByText(ts('errors.twoFactorRequired'))).toBeVisible();

  const secret = await enableTwoFactor(site, 'tr');
  await site.context().close();
  await admin.goto(userUrl);
  await expect(admin.getByTestId('user-2fa')).toHaveText(ta('users.yes'));
  await form.getByLabel(ta('roles.FINANCE'), { exact: true }).check();
  await form.getByLabel(tc('market.TR'), { exact: true }).check();
  await form.getByRole('button', { name: ta('users.roles.submit') }).click();
  await expect(form.getByText(ta('users.roles.saved'))).toBeVisible();

  // Finans görevlisi panele girer: yalnızca kendi bölümü (kullanıcılar) menüde.
  const finance = await adminLogin(browser, email, secret);
  await expect(finance.getByTestId('staff-roles')).toHaveText(ta('roles.FINANCE'));
  await expect(finance.getByRole('link', { name: ta('nav.users') })).toBeVisible();
  await expect(finance.getByRole('link', { name: ta('nav.auditLog') })).toHaveCount(0);
  await finance.goto(`${ADMIN}/tr/tr/audit-log`);
  await expect(finance.getByText(ta('noAccess.title'))).toBeVisible();

  // Yönetici rol değişikliğini ve görüntülemeyi denetim kaydında görür.
  await admin.goto(userUrl);
  await admin.getByTestId('user-audit-link').click();
  await expect(
    admin.getByTestId('audit-row').filter({ hasText: 'staff.role_granted' }),
  ).toHaveCount(1);
  await expect(
    admin.getByTestId('audit-row').filter({ hasText: 'staff.user_viewed' }).first(),
  ).toBeVisible();
});

test('TR: kurumsal başvuru reddedilir, gerekçe kullanıcıya gider; yeniden gönderim onaylanınca seviye 3', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const seller = await (await browser.newContext()).newPage();
  await orderSeller(seller);
  const legalName = `E2E Ticaret ${Date.now()} Ltd. Şti.`;

  // Kurumsal bilgiler ve belge.
  await seller.goto(`${WEB.TR}/tr/hesabim/dogrulama`);
  await seller.getByLabel(t('verification.business.taxId'), { exact: true }).fill(randomVkn());
  await seller.getByLabel(t('verification.business.legalName'), { exact: true }).fill(legalName);
  await seller
    .getByLabel(t('verification.business.address'), { exact: true })
    .fill('Moda Cad. No: 1');
  await seller.getByLabel(t('verification.business.city'), { exact: true }).fill('İstanbul');
  await seller.getByRole('button', { name: t('verification.business.save') }).click();
  await expect(seller.getByText(t('verification.business.saved'))).toBeVisible();
  const upload = async () => {
    await seller.getByLabel(t('verification.business.document'), { exact: true }).setInputFiles({
      name: 'vergi-levhasi.png',
      mimeType: 'image/png',
      buffer: blockPng(),
    });
    await seller.getByRole('button', { name: t('verification.business.submit') }).click();
    await expect(seller.getByTestId('business-status')).toContainText(
      t('verification.business.status.PENDING'),
    );
  };
  await upload();

  // Risk görevlisi reddeder.
  const risk = await adminSession(browser, 'RISK');
  await risk.getByRole('link', { name: ta('nav.businessReviews') }).click();
  await risk.getByRole('link', { name: legalName }).click();
  await expect(risk.getByTestId('business-legalName')).toHaveText(legalName);
  await expect(risk.getByTestId('business-verified-name')).toHaveText('Ayşe Yılmaz');
  await expect(risk.getByTestId('business-documents').getByRole('link')).toHaveCount(1);
  const note = 'Vergi levhası okunmuyor; net bir tarama yükleyin.';
  const reject = risk.getByTestId('business-reject');
  await reject.getByLabel(ta('businessReviews.reject.note')).fill(note);
  await reject.getByRole('button', { name: ta('businessReviews.reject.submit') }).click();
  // Karar sonrası sayfa yenilenir: karar ve gerekçe görünür, formlar kalkar.
  await expect(risk.getByTestId('business-decided')).toContainText(note);
  await expect(risk.getByTestId('business-status')).toHaveText(
    ta('businessReviews.status.REJECTED'),
  );

  // Kullanıcı gerekçeyi görür, belgeyi yeniden gönderir.
  await seller.reload();
  await expect(seller.getByTestId('business-status')).toContainText(
    t('verification.business.status.REJECTED'),
  );
  await expect(seller.getByText(note)).toBeVisible();
  await upload();

  // Onay: kurumsal mağaza (seviye 3).
  await risk.reload();
  await risk.getByTestId('business-approve').getByRole('button').click();
  await expect(risk.getByTestId('business-status')).toHaveText(
    ta('businessReviews.status.APPROVED'),
  );
  await risk.getByRole('link', { name: ta('businessReviews.openUser') }).click();
  await expect(risk.getByTestId('user-kyc')).toHaveText('3');

  await seller.reload();
  await expect(seller.getByTestId('business-status')).toContainText(
    t('verification.business.status.APPROVED'),
  );
});

test('TR: panel özeti bekleyen işleri ve grafikleri gösterir, menü başlıklıdır, telefonda açılır', async ({
  browser,
}) => {
  const admin = await adminSession(browser, 'ADMIN');
  await expect(admin.getByTestId('home-queues').getByRole('link')).toHaveCount(16);
  await expect(admin.getByTestId('home-gmvMinor')).toBeVisible();
  const menu = admin.getByTestId('admin-menu');
  for (const group of ['content', 'care', 'people', 'money', 'revenue', 'system']) {
    await expect(menu.getByRole('heading', { name: ta(`nav.groups.${group}`) })).toBeVisible();
  }
  await admin.getByTestId('queue-moderation').click();
  await expect(admin).toHaveURL(/\/tr\/tr\/moderation$/);
  await expect(menu.getByRole('link', { name: ta('nav.moderation'), exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );

  await admin.setViewportSize({ width: 390, height: 844 });
  await expect(menu).toBeHidden();
  await admin.getByTestId('admin-menu-toggle').click();
  await menu.getByRole('link', { name: ta('nav.support'), exact: true }).click();
  await expect(admin).toHaveURL(/\/tr\/tr\/support$/);
  await expect(menu).toBeHidden();
  await admin.goto(`${ADMIN}/tr/tr`);
  expect(
    await admin.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);
});
