import { expect, test, type Browser, type Page } from '@playwright/test';
import {
  ADMIN,
  enableTwoFactor,
  grantRole,
  messages,
  PASSWORD,
  registerAndLogin,
  totp,
  uniqueEmail,
  WEB,
} from './support';

const ta = messages('tr', 'admin');
const ts = messages('tr', 'settings');
const tb = messages('bg');
/** Değişiklik BG marketinde yapılır: TR'deki puan testleri (eşik 3) paralel koşarken etkilenmez. */
const NEW_MIN = '7';

async function adminSession(page: Page, browser: Browser): Promise<Page> {
  const email = uniqueEmail('e2e-ayar');
  await registerAndLogin(page, WEB.TR, 'tr', { email, password: PASSWORD, displayName: 'Deniz' });
  const secret = await enableTwoFactor(page, 'tr');
  grantRole(email, 'ADMIN', 'BG');
  const admin = await (await browser.newContext()).newPage();
  await admin.goto(`${ADMIN}/tr/login`);
  await admin.getByLabel(ta('login.email'), { exact: true }).fill(email);
  await admin.getByLabel(ta('login.password'), { exact: true }).fill(PASSWORD);
  await admin.getByRole('button', { name: ta('login.submit') }).click();
  // 2FA'yı açarken kullanılan kod tekrar kabul edilmez: sonraki adımın kodu.
  await admin.getByLabel(ta('login.code'), { exact: true }).fill(totp(secret, Date.now() + 30_000));
  await admin.getByRole('button', { name: ta('login.verify') }).click();
  await expect(admin).toHaveURL(`${ADMIN}/tr/bg`);
  return admin;
}

test('BG: yönetici puan eşiğini değiştirir; site güncellenir, geçmişten geri alınır', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);

  const run = Date.now().toString(36);
  const reason = `Bulgaristan için daha güvenilir ortalama ${run}`;
  const admin = await adminSession(page, browser);
  await admin
    .getByRole('navigation', { name: ta('nav.label') })
    .getByRole('link', { name: ta('nav.settings') })
    .click();
  await expect(admin.getByRole('heading', { level: 1, name: ta('settings.title') })).toBeVisible();
  const card = admin.getByTestId('settings-section-reviews');
  await card.getByRole('link', { name: ts('sections.reviews') }).click();
  await expect(
    admin.getByRole('heading', { level: 1, name: ts('sections.reviews') }),
  ).toBeVisible();

  // Önceki yarım kalmış koşudan panel değişikliği kaldıysa bölüm dosya değerine döndürülür.
  const reset = admin.getByTestId('settings-reset');
  if (await reset.getByRole('button', { name: ta('settings.reset') }).isEnabled()) {
    await reset.getByLabel(ta('settings.reason'), { exact: true }).fill(`E2E başlangıcı ${run}`);
    await reset.getByRole('button', { name: ta('settings.reset') }).click();
    await expect(admin.getByText(ta('settings.resetDone'))).toBeVisible();
  }

  // Satıcı profili (BG): yorum yokken "ortalama en az N değerlendirmeyle" metni.
  const sellerContext = await browser.newContext();
  const seller = await sellerContext.newPage();
  await registerAndLogin(seller, WEB.BG, 'bg', {
    email: uniqueEmail('e2e-ayar-bg'),
    password: PASSWORD,
    displayName: 'Мила',
  });
  await seller.getByRole('link', { name: tb('profile.viewPublic') }).click();
  await expect(seller.getByTestId('public-name')).toHaveText('Мила');
  const profileUrl = seller.url();
  const summary = seller.getByTestId('seller-reviews').getByTestId('reviews-summary');
  const notEnough = (min: string) => tb('reviews.notEnough').replace('{min}', min);
  await expect(async () => {
    await seller.goto(profileUrl);
    await expect(summary).not.toContainText(notEnough(NEW_MIN), { timeout: 1_000 });
  }).toPass({ timeout: 45_000 });

  // Alan değişince "kaydedilmedi" ve "varsayılandan farklı" işaretleri.
  const form = admin.getByTestId('settings-form');
  const field = form.getByTestId('setting-reviews.minCount');
  await field.getByRole('spinbutton').fill(NEW_MIN);
  await expect(field).toContainText(ta('settings.badges.unsaved'));
  await expect(field).toContainText(ta('settings.badges.changed'));

  // Fark önizlemesi ve gerekçe.
  await admin.getByTestId('settings-preview').click();
  const diff = admin.getByTestId('settings-diff');
  await expect(diff).toContainText(ts('fields.reviews__minCount'));
  await expect(diff).toContainText(NEW_MIN);
  await admin.getByTestId('settings-save').click();
  await expect(diff.getByText(ta('settings.reasonRequired')).first()).toBeVisible();
  await diff.getByLabel(ta('settings.reason'), { exact: true }).fill(reason);
  await admin.getByTestId('settings-save').click();
  await expect(admin.getByText(ta('settings.saved'))).toBeVisible();
  await expect(field).not.toContainText(ta('settings.badges.unsaved'));
  await expect(admin.getByTestId('settings-history')).toContainText(reason);

  // API doğrulaması: sınır dışı değer alan hatasıyla döner, kayıt değişmez.
  await field.getByRole('spinbutton').fill('0');
  await admin.getByTestId('settings-preview').click();
  await diff.getByLabel(ta('settings.reason'), { exact: true }).fill('Sınır denemesi');
  await admin.getByTestId('settings-save').click();
  await expect(field).toContainText(ta('settings.issues.too_small'));
  await admin.getByRole('button', { name: ta('settings.discard') }).click();
  await expect(field.getByRole('spinbutton')).toHaveValue(NEW_MIN);

  // Site en geç yenileme aralığında yeni eşiği gösterir (compose: 5 sn).
  await expect(async () => {
    await seller.goto(profileUrl);
    await expect(summary).toContainText(notEnough(NEW_MIN), { timeout: 1_000 });
  }).toPass({ timeout: 45_000 });

  // Kilitli alan: ödeme sağlayıcısı panelden değişmez.
  await admin.goto(`${ADMIN}/tr/bg/settings/payments`);
  const provider = admin.getByTestId('setting-payments.provider');
  await expect(provider).toContainText(ta('settings.badges.locked'));
  await expect(provider.getByRole('combobox')).toBeDisabled();

  // Geçmişten geri al: bölüm önceki hâline (dosya değeri) döner.
  await admin.goto(`${ADMIN}/tr/bg/settings/reviews`);
  const change = admin.getByTestId('settings-change').filter({ hasText: reason });
  await change.locator('summary').click();
  const revert = change.getByTestId('settings-revert');
  await revert.getByLabel(ta('settings.reason'), { exact: true }).fill(`Deneme bitti ${run}`);
  await revert.getByRole('button', { name: ta('settings.revert') }).click();
  await expect(admin.getByText(ta('settings.reverted'))).toBeVisible();
  await expect(admin.getByTestId('settings-history')).toContainText(ta('settings.revertBadge'));
  await expect(
    admin.getByTestId('settings-form').getByTestId('setting-reviews.minCount'),
  ).not.toContainText(ta('settings.badges.changed'));

  await expect(async () => {
    await seller.goto(profileUrl);
    await expect(summary).not.toContainText(notEnough(NEW_MIN), { timeout: 1_000 });
  }).toPass({ timeout: 45_000 });

  await admin.context().close();
  await sellerContext.close();
});

test('BG: yönetici mağaza paketinin fiyatını panelden değiştirir ve geri alır', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const run = Date.now().toString(36);
  const reason = `Galeri paketi kampanyası ${run}`;
  const plans = messages('tr', 'listing');
  const admin = await adminSession(page, browser);
  await admin.goto(`${ADMIN}/tr/bg/settings/stores`);

  const reset = admin.getByTestId('settings-reset');
  if (await reset.getByRole('button', { name: ta('settings.reset') }).isEnabled()) {
    await reset.getByLabel(ta('settings.reason'), { exact: true }).fill(`E2E başlangıcı ${run}`);
    await reset.getByRole('button', { name: ta('settings.reset') }).click();
    await expect(admin.getByText(ta('settings.resetDone'))).toBeVisible();
  }

  // Sepet testinin mağazaları perakende paketi alır: paralel koşuda etkilenmesin diye galeri.
  const plan = admin.getByTestId('plan-gallery');
  await expect(plan).toContainText(plans('stores.plans.gallery.name'));
  await expect(admin.getByTestId('plan-retail')).toBeVisible();
  const price = admin.getByTestId('plan-gallery-3');
  await expect(price).toHaveValue('159');

  // Geçersiz tutar kaydı kapatır; geçerli tutar aylık karşılığını gösterir.
  await price.fill('bedava');
  await expect(plan).toContainText(ta('settings.plans.invalid'));
  await price.fill('149,90');
  await expect(plan).toContainText(/49,97/);

  await admin.getByTestId('settings-preview').click();
  const diff = admin.getByTestId('settings-diff');
  await expect(diff).toContainText(plans('stores.plans.gallery.name'));
  await expect(diff).toContainText('159,00');
  await expect(diff).toContainText('149,90');
  await diff.getByLabel(ta('settings.reason'), { exact: true }).fill(reason);
  await admin.getByTestId('settings-save').click();
  await expect(admin.getByText(ta('settings.saved'))).toBeVisible();
  await admin.reload();
  await expect(price).toHaveValue('149,90');

  const change = admin.getByTestId('settings-change').filter({ hasText: reason });
  await change.locator('summary').click();
  const revert = change.getByTestId('settings-revert');
  await revert.getByLabel(ta('settings.reason'), { exact: true }).fill(`Deneme bitti ${run}`);
  await revert.getByRole('button', { name: ta('settings.revert') }).click();
  await expect(admin.getByText(ta('settings.reverted'))).toBeVisible();
  await expect(price).toHaveValue('159');
  await admin.context().close();
});
