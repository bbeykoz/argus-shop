import { expect, test, type Page } from '@playwright/test';
import {
  ADMIN,
  API,
  blockPng,
  enableTwoFactor,
  grantRole,
  messages,
  randomDigits,
  registerAndLogin,
  totp,
  uniqueEmail,
  verifyPhone,
  WEB,
} from './support';

const PASSWORD = 'E2e-Test-Parola-2026';
const LANGUAGES = { tr: 'Türkçe', bg: 'Български', en: 'English' } as const;
const ta = messages('tr', 'admin');

/** `Ad ({language})` gibi etiketlerdeki dil adı. */
const inLanguage = (key: string, locale: keyof typeof LANGUAGES) =>
  ta(key).replace('{language}', LANGUAGES[locale]);

async function adminLogin(admin: Page, email: string) {
  await admin.goto(`${ADMIN}/tr`);
  await expect(admin).toHaveURL(`${ADMIN}/tr/login`);
  await admin.getByLabel(ta('login.email'), { exact: true }).fill(email);
  await admin.getByLabel(ta('login.password'), { exact: true }).fill(PASSWORD);
  await admin.getByRole('button', { name: ta('login.submit') }).click();
}

test('TR: 2FA kapalı hesap yönetim paneline giremez', async ({ page }) => {
  test.setTimeout(90_000);
  const email = uniqueEmail('e2e-admin-2fa-yok');
  await registerAndLogin(page, WEB.TR, 'tr', { email, password: PASSWORD, displayName: 'Deniz' });
  await adminLogin(page, email);
  await expect(page.getByText(ta('login.twoFactorRequired'))).toBeVisible();
  await expect(page.getByTestId('open-security')).toHaveAttribute(
    'href',
    /\/tr\/hesabim\/guvenlik$/,
  );
});

test('BG: oyunun afişi ve tanıtımı panelden değişir; küçük görsel reddedilir', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const email = uniqueEmail('e2e-afis');
  await registerAndLogin(page, WEB.BG, 'bg', { email, password: PASSWORD, displayName: 'Mira' });
  const subscriber = `88${randomDigits(7)}`;
  await verifyPhone(page, 'bg', `0${subscriber}`, `+359${subscriber}`);
  const secret = await enableTwoFactor(page, 'bg');
  grantRole(email, 'CATALOG_ADMIN', 'BG');

  const admin = await (await browser.newContext()).newPage();
  await adminLogin(admin, email);
  await admin.getByLabel(ta('login.code'), { exact: true }).fill(totp(secret, Date.now() + 30_000));
  await admin.getByRole('button', { name: ta('login.verify') }).click();
  await expect(admin.getByTestId('staff-roles')).toBeVisible();

  const headers = { 'X-Argus-Market': 'BG', 'X-Argus-Locale': 'bg' };
  const tree = (await (await admin.request.get(`${API}/v1/categories`, { headers })).json()) as {
    id: string;
    key: string;
  }[];
  const digital = tree.find((node) => node.key === 'digital')!.id;
  await admin.goto(`${ADMIN}/tr/bg/catalog/${digital}`);
  await admin
    .getByTestId('attribute-table')
    .getByRole('row')
    .filter({ has: admin.getByText('game', { exact: true }) })
    .getByRole('link')
    .click();
  // Başka testin kullanmadığı bir oyun.
  const row = admin.getByTestId('option-row').filter({ hasText: 'wolfteam' });
  await row.locator('summary').click();
  const image = row.getByTestId('catalog-image');
  const upload = async (width: number, height: number) => {
    await image
      .locator('input[type=file]')
      .setInputFiles({ name: 'afis.png', mimeType: 'image/png', buffer: blockPng(width, height) });
    await image.getByRole('button', { name: ta('catalog.image.upload') }).click();
  };
  await upload(300, 400);
  await expect(image.getByText(messages('tr', 'catalog')('errors.imageSize'))).toBeVisible();
  await upload(600, 800);
  await expect(image.getByText(ta('catalog.image.saved'))).toBeVisible();
  await expect(image.locator('img')).toHaveAttribute('src', /\/poster\.webp$/);

  const listed = async () => {
    const response = await admin.request.get(`${API}/v1/games`, { headers });
    const { items } = (await response.json()) as {
      items: { value: string; imageUrl: string | null }[];
    };
    return items.find((game) => game.value === 'wolfteam')!.imageUrl;
  };
  expect(await listed()).toContain('/poster.webp');

  // Kaldırılınca kendi çizimimiz döner.
  await image.getByRole('button', { name: ta('catalog.image.remove') }).click();
  await expect(image.getByText(ta('catalog.image.none'))).toBeVisible();
  expect(await listed()).toBeNull();
});

test('TR: personel yeni kategori ve alanlar tanımlar; ilan formu kod değişmeden oluşur', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const t = messages('tr');
  const tListing = messages('tr', 'listing');
  const id = randomDigits(6);
  const email = uniqueEmail('e2e-katalog');

  // Site: kayıt, telefon (ilan için) ve 2FA (panel için). Rol yönetim komutuyla verilir.
  await registerAndLogin(page, WEB.TR, 'tr', { email, password: PASSWORD, displayName: 'Kaan' });
  const subscriber = `533${randomDigits(7)}`;
  await verifyPhone(page, 'tr', `0${subscriber}`, `+90${subscriber}`);
  const secret = await enableTwoFactor(page, 'tr');
  grantRole(email, 'CATALOG_ADMIN', 'TR');

  // Panel: şifre, sonra TOTP (2FA'yı açarken kullanılan kod tekrar kabul edilmez: sonraki adım).
  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  await adminLogin(admin, email);
  await expect(admin.getByRole('heading', { level: 1, name: ta('login.mfaTitle') })).toBeVisible();
  await admin.getByLabel(ta('login.code'), { exact: true }).fill(totp(secret, Date.now() + 30_000));
  await admin.getByRole('button', { name: ta('login.verify') }).click();
  await expect(admin).toHaveURL(`${ADMIN}/tr/tr`);
  await expect(admin.getByTestId('staff-roles')).toHaveText(ta('roles.CATALOG_ADMIN'));

  // Yetkisi olmayan market: sayfa açılmaz.
  await admin.goto(`${ADMIN}/tr/bg`);
  await expect(admin.getByTestId('no-access')).toBeVisible();
  await admin.goto(`${ADMIN}/tr/tr`);

  // Yeni ana kategori.
  const name = { tr: `Drone ${id}`, bg: `Дрон ${id}`, en: `Drone ${id}` };
  await admin
    .getByRole('navigation', { name: ta('nav.label') })
    .getByRole('link', { name: ta('nav.catalog') })
    .click();
  const categoryForm = admin.getByTestId('category-form');
  await categoryForm.getByLabel(ta('catalog.key'), { exact: true }).fill(`e2e.drones${id}`);
  await categoryForm
    .getByLabel(ta('catalog.listingType'), { exact: true })
    .selectOption({ label: ta('catalog.listingTypes.PHYSICAL') });
  for (const locale of ['tr', 'bg', 'en'] as const) {
    await categoryForm
      .getByLabel(inLanguage('catalog.names', locale), { exact: true })
      .fill(name[locale]);
  }
  await categoryForm.getByRole('button', { name: ta('catalog.create') }).click();
  await expect(admin.getByTestId('category-title')).toHaveText(name.tr);
  const categoryUrl = admin.url();

  // Zorunlu tekli seçim alanı; seçenekler elle ve CSV ile.
  await admin.getByTestId('attribute-new').locator('summary').click();
  let attributeForm = admin.getByTestId('attribute-form');
  await attributeForm.getByLabel(ta('attributes.key'), { exact: true }).fill('model');
  await attributeForm
    .getByLabel(ta('attributes.type'), { exact: true })
    .selectOption({ label: ta('attributes.types.SELECT') });
  for (const locale of ['tr', 'bg', 'en'] as const) {
    await attributeForm
      .getByLabel(`${ta('attributes.name')} (${LANGUAGES[locale]})`, { exact: true })
      .fill(locale === 'bg' ? 'Модел' : 'Model');
  }
  await attributeForm.getByLabel(ta('attributes.required'), { exact: true }).check();
  await attributeForm.getByRole('button', { name: ta('attributes.create') }).click();
  await expect(admin.getByTestId('attribute-title')).toHaveText('Model');

  const addOption = admin.getByTestId('option-add');
  await addOption.getByLabel(ta('options.value'), { exact: true }).fill('dji-mini-4');
  for (const locale of ['tr', 'bg', 'en'] as const) {
    await addOption
      .getByLabel(inLanguage('options.label', locale), { exact: true })
      .fill('DJI Mini 4');
  }
  await addOption.getByRole('button', { name: ta('options.add') }).click();
  await expect(addOption.getByRole('status')).toHaveText(ta('options.added'));

  await admin.getByText(ta('options.import.title')).click();
  const importForm = admin.getByTestId('option-import');
  await importForm
    .getByLabel(ta('options.import.text'), { exact: true })
    .fill('value,parent,tr,bg,en\nautel-evo,,Autel EVO,Autel EVO,Autel EVO\n');
  await importForm.getByRole('button', { name: ta('options.import.submit') }).click();
  await expect(importForm.getByRole('status')).toContainText('1');
  await expect(admin.getByTestId('option-row')).toHaveCount(2);

  // İsteğe bağlı sayı alanı (aralık ve birimle).
  await admin.goto(categoryUrl);
  await admin.getByTestId('attribute-new').locator('summary').click();
  attributeForm = admin.getByTestId('attribute-form');
  await attributeForm.getByLabel(ta('attributes.key'), { exact: true }).fill('flightTime');
  await attributeForm
    .getByLabel(ta('attributes.type'), { exact: true })
    .selectOption({ label: ta('attributes.types.NUMBER') });
  const flight = { tr: 'Uçuş süresi', bg: 'Време за полет', en: 'Flight time' };
  for (const locale of ['tr', 'bg', 'en'] as const) {
    await attributeForm
      .getByLabel(`${ta('attributes.name')} (${LANGUAGES[locale]})`, { exact: true })
      .fill(flight[locale]);
    await attributeForm
      .getByLabel(inLanguage('attributes.units', locale), { exact: true })
      .fill(locale === 'tr' ? 'dk' : 'min');
  }
  await attributeForm.getByLabel(ta('attributes.min'), { exact: true }).fill('1');
  await attributeForm.getByLabel(ta('attributes.max'), { exact: true }).fill('120');
  await attributeForm.getByRole('button', { name: ta('attributes.create') }).click();
  await expect(attributeForm.getByRole('status')).toHaveText(ta('attributes.created'));
  const preview = admin.getByTestId('form-preview');
  await expect(preview.getByText('Model', { exact: true })).toBeVisible();
  await expect(preview.getByText(`${flight.tr} (isteğe bağlı)`)).toBeVisible();
  await adminContext.close();

  // Site: aynı kullanıcı yeni kategoride ilan verir; alanlar şemadan gelir.
  await page.goto(`${WEB.TR}/tr`);
  await page.getByTestId('nav-post-listing').click();
  await page.getByTestId('category-level').getByRole('button', { name: name.tr }).click();
  const title = `Az kullanılmış drone ${id}`;
  await page.getByLabel(t('wizard.details.titleLabel'), { exact: true }).fill(title);
  await page
    .getByLabel(t('wizard.details.descriptionLabel'), { exact: true })
    .fill('Kutusunda, iki batarya ve çanta ile birlikte. Kargo ile gönderebilirim.');
  await expect(page.getByText('Birim: dk')).toBeVisible();
  await page.getByLabel('Model', { exact: true }).selectOption({ label: 'DJI Mini 4' });
  await page.getByLabel(`${flight.tr} (isteğe bağlı)`, { exact: true }).fill('34');
  await page.getByTestId('step-next').click();

  await expect(page).toHaveURL(/step=photos/);
  await page
    .getByTestId('photo-input')
    .setInputFiles({ name: 'drone.png', mimeType: 'image/png', buffer: blockPng() });
  await expect(page.getByTestId('photo-item')).toHaveAttribute('data-status', 'READY', {
    timeout: 30_000,
  });
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=price/);
  await page.getByLabel(t('wizard.price.label'), { exact: true }).fill('15.000');
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=location/);
  await page
    .getByLabel(t('wizard.location.levels.TR.1'), { exact: true })
    .selectOption({ label: 'İstanbul' });
  const district = page.getByLabel(t('wizard.location.levels.TR.2'), { exact: true });
  await expect(district.locator('option', { hasText: 'Kadıköy' })).toHaveCount(1);
  await district.selectOption({ label: 'Kadıköy' });
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=delivery/);
  await page.getByLabel(tListing('delivery.SHIPPING'), { exact: true }).check();
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=preview/);
  await page.getByTestId('publish').click();
  await expect(page.getByTestId('published-notice')).toHaveText(t('myListings.published.active'));

  // İlan sayfası alanları gösterir.
  await page.getByTestId('my-listings').getByRole('link', { name: title }).click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(page.getByText('DJI Mini 4')).toBeVisible();
});
