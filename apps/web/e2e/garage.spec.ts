import { expect, test } from '@playwright/test';
import { accountNav, messages, orderBuyer, WEB } from './support';

/** Garajım ve Evim (ADR-0141): araç eklenir, son günü görünür, ilana çevrilir, silinir. */
test('TR: araç ekle, hatırlatma gör, ilana çevir, sil', async ({ browser }) => {
  test.setTimeout(240_000);
  const t = messages('tr');
  const page = await orderBuyer(browser);

  await page.goto(`${WEB.TR}/tr/hesabim`);
  await accountNav(page, 'tr', 'garage').click();
  await page.getByTestId('garage-add-vehicles.cars').click();
  const form = page.getByTestId('garage-form');
  await form.getByTestId('garage-save').click();
  await expect(form.getByText(t('wizard.details.required')).first()).toBeVisible();

  await form.locator('#attr-brand').selectOption({ label: 'Renault' });
  await expect(form.locator('#attr-series')).toBeEnabled();
  await form.locator('#attr-series').selectOption({ label: 'Clio' });
  await form.locator('#attr-year').fill('2020');
  await form.locator('#attr-km').fill('60000');
  const due = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  await form.locator('#garage-date-inspection').fill(due);
  await form.getByTestId('garage-save').click();

  const item = page.getByTestId('garage-item');
  await expect(item.getByRole('heading')).toHaveText(/Renault Clio/);
  await expect(item.getByTestId('garage-date-inspection')).toContainText(/[456]/);

  await item.getByTestId('garage-sell').click();
  await expect(page).toHaveURL(/\/tr\/ilan-ver\//);
  await expect(page.getByLabel(t('wizard.details.titleLabel'), { exact: true })).toHaveValue(
    /Renault Clio 2020/,
  );

  await page.goto(`${WEB.TR}/tr/hesabim/garajim`);
  await expect(page.getByTestId('garage-sell')).toHaveText(t('garage.continueListing'));
  await page.getByTestId('garage-edit').click();
  page.on('dialog', (dialog) => dialog.accept());
  await page.getByTestId('garage-delete').click();
  await expect(page.getByTestId('garage-item')).toHaveCount(0);
});
