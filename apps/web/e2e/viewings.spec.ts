import { expect, test } from '@playwright/test';
import { orderBuyer, publishHome, randomDigits, WEB } from './support';

/** Ev gezme randevusu (ADR-0149): satıcı saat açar, alıcı seçer, not yalnızca ona görünür. */
test('TR: gezme saati açma, randevu alma ve iptal', async ({ browser }) => {
  test.setTimeout(240_000);
  const [seller, buyer] = await Promise.all([orderBuyer(browser), orderBuyer(browser)]);
  const title = `Randevu testi daire ${randomDigits(6)}`;
  await publishHome(seller, title, { area: '110', price: '4.500.000' });
  await seller.getByTestId('my-listings').getByRole('link', { name: title }).click();
  await expect(seller.getByRole('heading', { level: 1, name: title })).toBeVisible();
  const url = seller.url();

  // Saat açılmadan alıcı bir şey görmez.
  await buyer.goto(url);
  await expect(buyer.getByTestId('listing-actions')).toBeVisible();
  await expect(buyer.getByTestId('viewing-picker')).toHaveCount(0);

  await seller.getByTestId('owner-viewings').click();
  await seller.getByTestId('viewing-planner-day').nth(2).click();
  for (const hour of ['10:00', '10:30']) {
    await seller.locator(`[data-testid="viewing-cell"][data-hour="${hour}"]`).click();
  }
  await seller.getByTestId('viewing-note').fill('Kapının önünde buluşalım');
  await seller.getByTestId('viewing-save').click();
  await expect(seller.getByTestId('viewing-saved')).toContainText('2 saat açık');

  await buyer.goto(url);
  const picker = buyer.getByTestId('viewing-picker');
  await expect(picker.getByTestId('viewing-book')).toBeDisabled();
  await expect(buyer.getByText('Kapının önünde')).toHaveCount(0);
  // Telefonda gün şeridi kendi içinde kayar, sayfayı genişletmez.
  const desktop = buyer.viewportSize()!;
  await buyer.setViewportSize({ width: 360, height: 800 });
  await expect(picker).toBeVisible();
  expect(
    await buyer.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  await buyer.setViewportSize(desktop);
  await picker.getByTestId('viewing-hour').first().click();
  await picker.getByTestId('viewing-book').click();
  const ticket = buyer.getByTestId('viewing-ticket');
  await expect(ticket.getByTestId('viewing-time')).toHaveText('10:00');
  await expect(ticket).toContainText('Kapının önünde buluşalım');
  await expect(ticket.getByTestId('viewing-calendar')).toHaveAttribute('href', /^data:text\/cal/);

  // Satıcı randevuyu listesinde görür; alınmış saat kapatılamaz.
  await seller.reload();
  await seller.getByTestId('viewing-planner-day').nth(2).click();
  await expect(seller.locator('[data-testid="viewing-cell"][data-hour="10:00"]')).toBeDisabled();
  await seller.goto(`${WEB.TR}/tr/hesabim/gezme-randevulari`);
  await expect(seller.getByTestId('viewing-ticket')).toHaveAttribute('data-role', 'SELLER');

  await ticket.getByTestId('viewing-cancel').click();
  await ticket.getByTestId('viewing-cancel-confirm').click();
  await expect(buyer.getByTestId('viewing-picker')).toBeVisible();
  await seller.reload();
  await expect(seller.getByTestId('viewings-empty')).toBeVisible();
});
