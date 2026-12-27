import { expect, test } from '@playwright/test';
import { messages, WEB } from './support';

/** Vitrin 2 (ADR-0116): gerçek açık tema seçilir, sayfa değişince kalır. */

const background = (selector: string) =>
  `getComputedStyle(document.querySelector('${selector}')).backgroundColor`;

test('TR: açık tema beyaz kart ve şerit gösterir, oyun dünyası gece kalır', async ({ page }) => {
  const t = messages('tr');
  await page.goto(`${WEB.TR}/tr`);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'space');
  await page.getByRole('combobox', { name: t('nav.theme.label') }).selectOption('light');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(await page.evaluate(background('html'))).toBe('rgb(238, 240, 244)');

  await page.goto(`${WEB.TR}/tr/kesfet/magazalar`);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(await page.evaluate(`getComputedStyle(document.body).color`)).toBe('rgb(27, 29, 36)');

  await page.goto(`${WEB.TR}/tr/kesfet/oyun`);
  expect(await page.evaluate(background('html'))).toBe('rgb(18, 19, 23)');
});
