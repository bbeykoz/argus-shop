import { expect, test } from '@playwright/test';
import {
  accountNav,
  messages,
  PASSWORD,
  randomDigits,
  registerAndLogin,
  uniqueEmail,
  WEB,
} from './support';

/** Rakip 2 (ADR-0120): davet bağlantısı, davet sayfası ve davetle üyelik. */
const t = messages('tr');

test('TR: üye bağlantısını paylaşır, arkadaşı davetle üye olur', async ({ browser }) => {
  test.setTimeout(180_000);
  const member = await (await browser.newContext()).newPage();
  await registerAndLogin(member, WEB.TR, 'tr', {
    email: uniqueEmail('e2e-davet-eden'),
    password: PASSWORD,
    displayName: `Ece ${randomDigits(4)}`,
  });
  await accountNav(member, 'tr', 'coupons').click();
  await expect(member).toHaveURL(`${WEB.TR}/tr/hesabim/kuponlar`);
  await expect(member.getByTestId('invite-joined')).toHaveText('0');
  const link = (await member.getByTestId('invite-link').textContent())?.trim() ?? '';
  expect(link).toMatch(/\/tr\/davet\/[0-9A-Z]{8}$/);

  // Arkadaş bağlantıyı açar, kod kayıt formuna taşınır.
  const friend = await (await browser.newContext()).newPage();
  await friend.goto(`${WEB.TR}${new URL(link).pathname}`);
  await expect(friend.getByTestId('invite-page')).toContainText('Ece');
  await friend.getByTestId('invite-join').click();
  await expect(friend.getByTestId('register-invite')).toBeVisible();
  await friend.getByLabel(t('auth.register.displayName'), { exact: true }).fill('Deniz');
  await friend
    .getByLabel(t('auth.register.email'), { exact: true })
    .fill(uniqueEmail('e2e-davetli'));
  await friend.getByLabel(t('auth.register.password'), { exact: true }).fill(PASSWORD);
  await friend.locator('input[name="acceptTerms"]').check();
  await friend.getByRole('button', { name: t('auth.register.submit') }).click();
  await expect(friend.getByTestId('register-sent')).toBeVisible();

  await member.reload();
  await expect(member.getByTestId('invite-joined')).toHaveText('1');
  await expect(member.getByTestId('invite-waiting')).toHaveText('1');

  // Tanınmayan kodda da üyelik yolu açıktır.
  await friend.goto(`${WEB.TR}/tr/davet/ZZZZZZZZ`);
  await expect(friend.getByTestId('invite-unknown')).toBeVisible();
});
