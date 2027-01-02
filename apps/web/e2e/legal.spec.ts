import { expect, test } from '@playwright/test';
import { adminSession, messages, WEB } from './support';

/**
 * Yasal metinler (Faz 9a, ADR-0066): alt bilgiden metne, dil yedeği, BG Bulgarca metin, kayıt
 * formu ve çerez bandındaki bağlantılar. Metinler compose tohumundan (`seed-legal`).
 */
const t = messages('tr');
const tLegal = messages('tr', 'legal');
const tBg = messages('bg', 'legal');

test("alt bilgiden sözleşmeye; sürüm geçmişi; TR'de Bulgarca metin yoksa Türkçe gösterilir", async ({
  page,
}) => {
  await page.goto(`${WEB.TR}/tr`);
  await page.getByTestId('footer-legal-terms').click();
  await expect(page).toHaveURL(`${WEB.TR}/tr/yasal/terms`);
  await expect(page.getByTestId('legal-title')).toHaveText(tLegal('types.TERMS'));
  await expect(
    page.getByTestId('legal-body').getByRole('heading', { level: 2 }).first(),
  ).toBeVisible();
  await expect(page.getByTestId('legal-versions').getByRole('link').first()).toBeVisible();
  await expect(page.getByTestId('legal-fallback')).toHaveCount(0);

  // Alt bilgide de aynı adda bağlantı var.
  await page
    .getByRole('main')
    .getByRole('link', { name: t('legal.all') })
    .click();
  await expect(page).toHaveURL(`${WEB.TR}/tr/yasal`);
  await expect(page.getByTestId('legal-index').getByRole('listitem')).toHaveCount(6);

  await page.goto(`${WEB.TR}/bg/pravna-informatsiya/terms`);
  await expect(page.getByTestId('legal-fallback')).toBeVisible();
  await expect(page.getByTestId('legal-title')).toHaveText(tLegal('types.TERMS'));

  await page.goto(`${WEB.BG}/bg/pravna-informatsiya/prohibited-items`);
  await expect(page.getByTestId('legal-title')).toHaveText(tBg('types.PROHIBITED_ITEMS'));
  await expect(page.getByTestId('legal-fallback')).toHaveCount(0);
  const missing = await page.goto(`${WEB.BG}/bg/pravna-informatsiya/unknown`);
  expect(missing?.status()).toBe(404);
});

test('kayıt formu ve çerez bandı yasal metinlere bağlanır', async ({ browser }) => {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  await page.goto(`${WEB.TR}/tr/kayit`);
  await expect(page.getByTestId('consent-policy')).toHaveAttribute('href', '/tr/yasal/cookies');
  const form = page.locator('form').filter({ has: page.locator('input[name="acceptTerms"]') });
  await expect(form.locator('a[href="/tr/yasal/terms"]')).toHaveAttribute('target', '_blank');
  await expect(form.locator('a[href="/tr/yasal/privacy"]')).toBeVisible();
  await expect(form.locator('a[href="/tr/yasal/marketing-consent"]')).toBeVisible();
  await context.close();
});

test('kurumsal sayfalar: alt bilgiden Hakkımızda, İletişim ve süzülen Sık sorulan sorular', async ({
  page,
}) => {
  const tInfo = messages('tr', 'info');
  await page.goto(`${WEB.TR}/tr/hakkimizda`);
  await expect(page.getByTestId('info-title')).toHaveText(tInfo('about.title'));
  await expect(page.getByTestId('money-path').getByRole('listitem')).toHaveCount(3);

  await page.getByTestId('footer-contact').click();
  await expect(page).toHaveURL(`${WEB.TR}/tr/iletisim`);
  await expect(page.getByTestId('contact-ways').getByRole('link')).toHaveCount(4);
  // Şirket kurulmadan boş bilgi satırı gösterilmez.
  await expect(page.getByTestId('company-details')).toHaveCount(0);

  await page.getByTestId('contact-faq').click();
  await expect(page).toHaveURL(`${WEB.TR}/tr/sss`);
  await expect(page.getByTestId('faq-safePay')).toBeVisible();
  // Kapıda ödeme yalnızca açık olduğu markette sorulur.
  await expect(page.getByTestId('faq-cod')).toHaveCount(0);
  await page.getByTestId('faq-search').fill('KOMISYON');
  await expect(page.getByTestId('faq-safePay')).toHaveCount(0);
  await expect(page.getByTestId('faq-commission')).toContainText('%5');

  await page.goto(`${WEB.BG}/bg/vaprosi`);
  await expect(page.getByTestId('faq-cod')).toBeVisible();
});

test('TR: yönetici soru ekler, başa taşır ve siler; site günceli gösterir (ADR-0153)', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const ta = messages('tr', 'admin');
  const admin = await adminSession(browser, 'ADMIN');
  admin.on('dialog', (dialog) => dialog.accept());
  await admin
    .getByRole('navigation', { name: ta('nav.label') })
    .getByRole('link', { name: ta('nav.faq'), exact: true })
    .click();
  await admin.getByTestId('faq-add').click();
  const question = `Fatura kesiyor musunuz ${Date.now()}?`;
  const text = admin.getByTestId('faq-text-tr');
  await admin.getByLabel(ta('faq.fields.topic'), { exact: true }).selectOption('selling');
  await text.getByLabel(ta('faq.fields.question'), { exact: true }).fill(question);
  await text.getByLabel(ta('faq.fields.answer'), { exact: true }).fill('Evet. Kesinti: ');
  await text.getByTestId('faq-value-commission').click();
  await expect(admin.getByTestId('faq-preview-tr')).toContainText('Evet. Kesinti: %5');
  await admin
    .getByTestId('faq-form')
    .getByRole('button', { name: ta('faq.save') })
    .click();

  const topic = admin.getByTestId('faq-topic-selling');
  const row = topic.getByRole('listitem').filter({ hasText: question });
  const order = async () =>
    (await topic.getByRole('listitem').allInnerTexts()).findIndex((item) =>
      item.includes(question),
    );
  await expect(row).toBeVisible();
  const before = await order();
  await row.getByTestId('faq-up').click();
  await expect.poll(order).toBe(before - 1);

  await page.goto(`${WEB.TR}/tr/sss`);
  await expect(page.getByText(question)).toBeVisible();
  await page.getByTestId('faq-search').fill(question);
  await expect(page.getByText('Evet. Kesinti: %5')).toBeVisible();

  await row.getByRole('link', { name: ta('faq.edit') }).click();
  await admin.getByTestId('faq-remove').getByRole('button').click();
  await expect(admin.getByTestId('faq-page')).toBeVisible();
  await expect(admin.getByText(question)).toHaveCount(0);
});
