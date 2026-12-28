import { expect, test, type Page } from '@playwright/test';
import {
  accountNav,
  messages,
  randomDigits,
  registerAndLogin,
  totp,
  uniqueEmail,
  verifyPhone,
  WEB,
} from './support';

// 1×1 PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

async function editProfile(page: Page, locale: 'tr' | 'bg', displayName: string, bio: string) {
  const t = messages(locale);
  await accountNav(page, locale, 'profile').click();
  await page.getByLabel(t('profile.displayName'), { exact: true }).fill(displayName);
  await page.getByLabel(t('profile.bio'), { exact: true }).fill(bio);
  await page.getByRole('button', { name: t('profile.save') }).click();
  await expect(page.getByText(t('profile.saved'))).toBeVisible();
}

test('TR: kayıt → doğrulama → giriş → SMS → profil ve fotoğraf → açık profil', async ({ page }) => {
  const t = messages('tr');
  const account = {
    email: uniqueEmail('e2e-tr'),
    password: 'E2e-Test-Parola-2026',
    displayName: 'Ayşe',
  };
  await registerAndLogin(page, WEB.TR, 'tr', account);
  expect(new URL(page.url()).pathname).toBe('/tr/hesabim');

  // Geçerli bir GSM aralığı (numara kütüphanesiyle doğrulanır).
  const subscriber = `532${randomDigits(7)}`;
  await verifyPhone(page, 'tr', `0${subscriber}`, `+90${subscriber}`);

  await editProfile(page, 'tr', 'Ayşe Yılmaz', 'Uçtan uca test profili');
  // Sunucu tarafı yükleme: imzalı adres → nesne deposu → API doğrulaması.
  await page.getByLabel(t('profile.avatarTitle'), { exact: true }).setInputFiles({
    name: 'avatar.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await expect(page.getByText('avatar.png', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: t('profile.avatarChange') }).click();
  await expect(page.getByText(t('profile.avatarSaved'))).toBeVisible();

  await page.getByRole('link', { name: t('profile.viewPublic') }).click();
  await expect(page).toHaveURL(/\/tr\/kullanici\/tr_[0-9a-f-]+$/);
  await expect(page.getByTestId('public-name')).toHaveText('Ayşe Yılmaz');
  await expect(page.getByText('Uçtan uca test profili')).toBeVisible();
  await expect(page.getByRole('main').getByRole('img', { name: 'Ayşe Yılmaz' })).toHaveAttribute(
    'src',
    /avatars\/tr\//,
  );
  // Kişisel veri açık profilde görünmez.
  await expect(page.locator('body')).not.toContainText(account.email);

  // Mağaza sayfası (Faz 6h): satışı olmayan satıcıda oran ve süreler "yeterli veri yok".
  await expect(page.getByTestId('store-stats')).toBeVisible();
  for (const stat of ['stat-success', 'stat-digital', 'stat-shipping']) {
    await expect(page.getByTestId(stat)).toHaveText(t('user.stats.notEnough'));
  }
  await expect(page.getByTestId('store-presence')).toBeVisible();

  // Çevrimiçi durumunu gizleyince mağaza sayfasında hiç gösterilmez; açınca geri gelir.
  const setOnlineStatus = async (visible: boolean) => {
    await page.goto(`${WEB.TR}/tr/hesabim`);
    await page.getByTestId('show-online-status').setChecked(visible);
    await page.getByRole('button', { name: t('profile.save') }).click();
    await expect(page.getByText(t('profile.saved'))).toBeVisible();
    await page.getByRole('link', { name: t('profile.viewPublic') }).click();
    await expect(page.getByTestId('public-name')).toHaveText('Ayşe Yılmaz');
  };
  await setOnlineStatus(false);
  await expect(page.getByTestId('store-presence')).toHaveCount(0);
  await setOnlineStatus(true);
  await expect(page.getByTestId('store-presence')).toBeVisible();
});

test('BG: Bulgarca arayüzle kayıt → doğrulama → giriş → SMS (+359) → profil', async ({ page }) => {
  const t = messages('bg');
  const account = {
    email: uniqueEmail('e2e-bg'),
    password: 'E2e-Test-Parola-2026',
    displayName: 'Мария',
  };
  await registerAndLogin(page, WEB.BG, 'bg', account);
  expect(new URL(page.url()).pathname).toBe('/bg/profil');
  await expect(page.locator('html')).toHaveAttribute('lang', 'bg-BG');

  const subscriber = `88${randomDigits(7)}`;
  await verifyPhone(page, 'bg', `0${subscriber}`, `+359${subscriber}`);
  await editProfile(page, 'bg', 'Мария Иванова', 'Профил за тестове');

  // Tema seçimi çerezde saklanır; sayfa yenilense de korunur.
  await page.getByRole('combobox', { name: t('nav.theme.label') }).selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  // BG marketinde Türkçe arayüz: aynı sayfanın Türkçe yoluna gidilir.
  await page
    .getByRole('banner')
    .getByRole('combobox', { name: messages('bg', 'common')('language.label') })
    .selectOption('tr');
  await expect(page).toHaveURL(`${WEB.BG}/tr/hesabim`);
});

test('TR: hesap silme → bekleme süresinde giriş → silmeyi iptal', async ({ page }) => {
  const t = messages('tr');
  const account = {
    email: uniqueEmail('e2e-del'),
    password: 'E2e-Test-Parola-2026',
    displayName: 'Silinecek',
  };
  await registerAndLogin(page, WEB.TR, 'tr', account);

  await accountNav(page, 'tr', 'privacy').click();
  await page.getByLabel(t('privacy.password'), { exact: true }).fill(account.password);
  await page.getByLabel(t('privacy.confirm'), { exact: true }).check();
  await page.getByRole('button', { name: t('privacy.deleteSubmit') }).click();

  // Oturum kapanır; giriş sayfası silme tarihini gösterir.
  await expect(page).toHaveURL(/\/tr\/giris\?deleted=\d{4}-\d{2}-\d{2}$/);
  await page.getByLabel(t('auth.login.email'), { exact: true }).fill(account.email);
  await page.getByLabel(t('auth.login.password'), { exact: true }).fill(account.password);
  await page.getByRole('button', { name: t('auth.login.submit') }).click();

  await page.getByTestId('cancel-deletion').click();
  await expect(page.getByTestId('cancel-deletion')).toBeHidden();
  await expect(page.getByRole('button', { name: t('privacy.deleteSubmit') })).toHaveCount(0);
  await accountNav(page, 'tr', 'privacy').click();
  await expect(page.getByRole('button', { name: t('privacy.deleteSubmit') })).toBeVisible();
});

test('oturum yokken hesap sayfası girişe yönlendirir ve sonra geri döner', async ({ page }) => {
  await page.goto(`${WEB.TR}/tr/hesabim/guvenlik`);
  await expect(page).toHaveURL(/\/tr\/giris\?next=%2Ftr%2Fhesabim%2Fguvenlik$/);
});

test('dil değiştirici aynı sayfanın çevrilmiş yoluna gider (TR marketinde Bulgarca)', async ({
  page,
}) => {
  await page.goto(`${WEB.TR}/tr/kayit`);
  await page
    .getByRole('combobox', { name: messages('tr', 'common')('language.label') })
    .selectOption('bg');
  await expect(page).toHaveURL(`${WEB.TR}/bg/registratsiya`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    messages('bg')('auth.register.title'),
  );
});

test('TR: iki adımlı doğrulama açılır; girişte yedek kodla ikinci adım', async ({ page }) => {
  const t = messages('tr');
  const account = {
    email: uniqueEmail('e2e-2fa'),
    password: 'E2e-Test-Parola-2026',
    displayName: 'Güvenli',
  };
  await registerAndLogin(page, WEB.TR, 'tr', account);
  await accountNav(page, 'tr', 'security').click();
  await expect(page.getByTestId('sessions')).toContainText(t('security.current'));

  await page.getByRole('button', { name: t('security.start') }).click();
  const secret = (await page.getByTestId('totp-secret').textContent())?.trim() ?? '';
  await page.getByLabel(t('security.code'), { exact: true }).fill(totp(secret));
  await page.getByRole('button', { name: t('security.enable') }).click();
  const codes = page.getByTestId('recovery-codes').getByRole('listitem');
  await expect(codes.first()).toBeVisible();
  const recovery = (await codes.first().textContent())?.trim() ?? '';

  await page.getByRole('button', { name: t('nav.logout'), exact: true }).click();
  await expect(page.getByRole('link', { name: t('nav.login') }).first()).toBeVisible();
  await page.goto(`${WEB.TR}/tr/giris`);
  await page.getByLabel(t('auth.login.email'), { exact: true }).fill(account.email);
  await page.getByLabel(t('auth.login.password'), { exact: true }).fill(account.password);
  await page.getByRole('button', { name: t('auth.login.submit') }).click();
  await expect(page.getByRole('heading', { level: 1, name: t('auth.mfa.title') })).toBeVisible();
  await page.getByLabel(t('auth.mfa.code'), { exact: true }).fill(recovery);
  await page.getByRole('button', { name: t('auth.mfa.submit') }).click();
  await expect(page.getByRole('heading', { level: 1, name: t('account.title') })).toBeVisible();
  await accountNav(page, 'tr', 'security').click();
  await expect(page.getByText(t('security.twoFactorOn'))).toBeVisible();
});
