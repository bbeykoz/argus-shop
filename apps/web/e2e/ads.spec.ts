import { expect, test, type Page } from '@playwright/test';
import { ADMIN, adminSession, blockPng, messages, WEB } from './support';

/**
 * Reklam alanları (Faz 8g, ADR-0059). Kampanya diğer testleri etkilemesin diye yalnızca az
 * kullanılan bir dijital alt kategoriye (abonelik) hedeflenir.
 */
const t = messages('tr');
const ta = messages('tr', 'admin');
const CATEGORY = `${WEB.TR}/tr/e-pin-ve-oyun/abonelik`;
const TARGET = 'https://example.com/argus-e2e-reklam';
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function addCreative(admin: Page, format: string, width: number, height: number) {
  const form = admin.getByTestId('ad-creative-add');
  await form.getByLabel(ta('ads.creative.format'), { exact: true }).selectOption(format);
  await form
    .getByLabel(ta('ads.creative.alt'), { exact: true })
    .fill(`Abonelik kampanyası ${format}`);
  await form.getByLabel(ta('ads.creative.targetUrl'), { exact: true }).fill(TARGET);
  await form.getByLabel(ta('ads.creative.file'), { exact: true }).setInputFiles({
    name: `${format}.png`,
    mimeType: 'image/png',
    buffer: blockPng(width, height),
  });
  await form.getByRole('button', { name: ta('ads.creative.add') }).click();
  // Eklenen görsel listede: sonraki form gönderimin sıfırlamasıyla çakışmaz.
  await expect(
    admin.getByTestId('ad-creatives').getByRole('img', { name: `Abonelik kampanyası ${format}` }),
  ).toBeVisible();
}

/**
 * Aynı gün önceki koşulardan kalan etkin kampanyalar dönüşümlü gösterilir; gösterim ve kare alan
 * sayımı bu testin kampanyasına düşsün diye önce arşivlenir.
 */
async function archiveLeftovers(admin: Page) {
  for (;;) {
    await admin.goto(`${ADMIN}/tr/tr/ads`);
    const leftover = admin
      .getByTestId('ad-campaigns')
      .getByRole('listitem')
      .filter({ hasText: 'E2E abonelik' })
      .filter({ hasText: ta('ads.status.ACTIVE') });
    if ((await leftover.count()) === 0) return;
    await leftover.first().getByRole('link').first().click();
    await admin.getByRole('button', { name: ta('ads.archive') }).click();
    await expect(admin.getByText(ta('ads.archived'))).toBeVisible();
  }
}

/** Yeni kampanya formunu doldurur ve kaydeder; kampanya bugün başlar ve biter. */
async function createCampaign(admin: Page, name: string, slots: string[], categoryKeys = '') {
  const form = admin.getByTestId('ad-campaign-new');
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
  await form.getByLabel(ta('ads.form.name'), { exact: true }).fill(name);
  await form.getByLabel(ta('ads.form.advertiser'), { exact: true }).fill('Örnek Yayın A.Ş.');
  await form.getByLabel(ta('ads.form.payer'), { exact: true }).fill('Örnek Ajans');
  await form.getByLabel(ta('ads.form.startDay'), { exact: true }).fill(today);
  await form.getByLabel(ta('ads.form.endDay'), { exact: true }).fill(today);
  for (const slot of slots) {
    await form.getByRole('checkbox', { name: new RegExp(escape(ta(`ads.slots.${slot}`))) }).check();
  }
  await form.getByLabel(ta('ads.form.categoryKeys'), { exact: true }).fill(categoryKeys);
  await form.getByRole('button', { name: ta('ads.form.create') }).click();
  await expect(admin).toHaveURL(/\/tr\/tr\/ads\/tr_[0-9a-f-]{36}$/);
  await expect(admin.getByRole('heading', { level: 1 })).toHaveText(name);
  await expect(admin.getByTestId('ad-missing-formats')).toBeVisible();
}

async function activate(admin: Page) {
  await expect(admin.getByTestId('ad-missing-formats')).toHaveCount(0);
  await admin.getByRole('button', { name: ta('ads.activate') }).click();
  await expect(admin.getByText(ta('ads.status.ACTIVE'), { exact: true })).toBeVisible();
}

test('TR: doğrudan kampanya dijital bölümde; pop-up günde bir; ağ yeri yalnızca onayla', async ({
  page,
  browser,
}) => {
  const admin = await adminSession(browser, 'ADMIN');
  await archiveLeftovers(admin);
  // Reklam ağına ayrılan yerler kampanya formunda yok, ayrı kutuda listelenir.
  await expect(admin.getByTestId('ad-network-slots')).toContainText(ta('ads.slots.LISTING_SIDE'));
  const form = admin.getByTestId('ad-campaign-new');
  await expect(
    form.getByRole('checkbox', { name: new RegExp(escape(ta('ads.slots.LISTING_SIDE'))) }),
  ).toHaveCount(0);
  // Kapalı kare yerler satılmaz.
  await expect(
    form.getByRole('checkbox', { name: new RegExp(escape(ta('ads.slots.DIGITAL_SQUARE_ABOVE'))) }),
  ).toHaveCount(0);

  await createCampaign(
    admin,
    `E2E abonelik ${Date.now()}`,
    ['DIGITAL_TOP', 'DIGITAL_POPUP'],
    'digital.subscriptions',
  );
  await addCreative(admin, 'LEADERBOARD', 728, 90);
  await addCreative(admin, 'POPUP', 600, 500);
  await activate(admin);

  // Site: pop-up açılır (tercih verilmiş; reklam çerezleri reddedilmiş).
  await page.goto(CATEGORY);
  const popup = page.getByTestId('ad-popup-DIGITAL_POPUP');
  await expect(popup).toBeVisible();
  await popup.getByTestId('ad-popup-close').click();
  await expect(popup).toBeHidden();

  const top = page.getByTestId('ad-DIGITAL_TOP');
  await expect(top.getByRole('img', { name: 'Abonelik kampanyası LEADERBOARD' })).toBeVisible();
  await expect(top).toContainText(t('ads.label'));
  await top.getByText(t('ads.why')).click();
  await expect(top.getByTestId('ad-why')).toContainText('Örnek Yayın A.Ş.');
  await expect(top.getByTestId('ad-why')).toContainText('Örnek Ajans');
  await expect(top.getByTestId('ad-why')).toContainText(t('ads.reasons.CATEGORY'));

  // Tıklama sayılır ve reklamverene yönlenir (hedef API'den).
  const href = await top.getByRole('link').getAttribute('href');
  const click = await page.request.get(`${WEB.TR}${href}`, { maxRedirects: 0 });
  expect(click.status()).toBe(302);
  expect(click.headers().location).toBe(TARGET);

  // Pop-up 24 saat içinde yeniden açılmaz.
  await page.reload();
  await expect(page.getByTestId('ad-DIGITAL_TOP')).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('ad-popup-DIGITAL_POPUP')).toBeHidden();

  // Reklam ağının yan bannerı: onay yokken yok; reklam çerezine onayla gri kutu (stub).
  await page.setViewportSize({ width: 1600, height: 900 });
  await expect(page.getByTestId('ad-network-DIGITAL_LEFT')).toHaveCount(0);
  await page.getByTestId('footer-consent').click();
  const banner = page.getByTestId('consent-banner');
  await banner.getByTestId('consent-ads').check();
  await banner.getByTestId('consent-save').click();
  await expect(banner).toBeHidden();
  await expect(page.getByTestId('ad-network-DIGITAL_LEFT')).toBeVisible();

  // Yönetim: gösterim ve tıklama günlük tabloda.
  await expect
    .poll(
      async () => {
        await admin.reload();
        return admin.getByTestId('ad-stats').textContent();
      },
      { timeout: 20_000 },
    )
    .toContain(ta('ads.slots.DIGITAL_TOP'));
});

test('TR: ana sayfanın iki yanında kampanya; yalnızca geniş ekranda ve içerikle çakışmadan', async ({
  page,
  browser,
}) => {
  const admin = await adminSession(browser, 'ADMIN');
  await admin.goto(`${ADMIN}/tr/tr/ads`);
  await createCampaign(admin, `E2E ana sayfa ${Date.now()}`, ['HOME_LEFT', 'HOME_RIGHT']);
  await addCreative(admin, 'SKYSCRAPER', 160, 600);
  await activate(admin);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${WEB.TR}/tr`);
  const left = page.getByTestId('ad-HOME_LEFT');
  const right = page.getByTestId('ad-HOME_RIGHT');
  await expect(left).toBeVisible();
  await expect(right).toBeVisible();
  const [l, c, r] = await Promise.all(
    [left, page.getByTestId('world-chooser'), right].map((item) => item.boundingBox()),
  );
  expect(l!.x + l!.width).toBeLessThanOrEqual(c!.x);
  expect(c!.x + c!.width).toBeLessThanOrEqual(r!.x);
  expect(r!.x + r!.width).toBeLessThanOrEqual(1440);

  // Dar ekranda yan bannerlar yok, sayfa yana kaymaz.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(left).toBeHidden();
  await expect(right).toBeHidden();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);

  // Diğer testlerin ana sayfasında kalmasın.
  await admin.getByRole('button', { name: ta('ads.archive') }).click();
  await expect(admin.getByText(ta('ads.archived'))).toBeVisible();
});

test('çerez bandı: ilk ziyarette açık, ret saklanır, alt bilgiden yeniden açılır', async ({
  browser,
}) => {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  await page.goto(`${WEB.TR}/tr`);
  const banner = page.getByTestId('consent-banner');
  await expect(banner).toBeVisible();
  await expect(banner.getByRole('heading')).toHaveText(t('consent.title'));
  // Kabul ve ret eşit düzeyde.
  await expect(banner.getByTestId('consent-accept')).toBeVisible();
  await banner.getByTestId('consent-reject').click();
  await expect(banner).toBeHidden();
  const cookie = (await context.cookies()).find((c) => c.name === 'argus_consent');
  expect(cookie?.value).toBe('v1.ads-0');

  await page.reload();
  await expect(page.getByTestId('consent-banner')).toHaveCount(0);
  await page.getByTestId('footer-consent').click();
  await expect(page.getByTestId('consent-settings')).toBeVisible();
  await expect(page.getByTestId('consent-ads')).not.toBeChecked();
  await context.close();
});
