import { expect, test } from '@playwright/test';
import { messages, WEB } from './support';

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
