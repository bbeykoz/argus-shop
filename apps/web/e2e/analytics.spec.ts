import { expect, test, type Page } from '@playwright/test';
import {
  adminSession,
  messages,
  orderBuyer,
  orderSeller,
  publishFashion,
  randomDigits,
} from './support';

/**
 * Faz 8k (ADR-0063): ilan sayfası görüntülemeyi çerezsiz bildirir; sohbet huniye girer. Finans
 * görevlisi panoda artışı görür; grafik ipucu, dönem kısayolu, kategori kırılımı ve tablo.
 * Testler paralel koştuğu için sayılar kesin değil, artış olarak denetlenir.
 */

const ta = messages('tr', 'admin');
const tm = messages('tr');

const count = async (admin: Page, testId: string) =>
  Number(((await admin.getByTestId(testId).textContent()) ?? '').replace(/\D/g, '') || '0');

test('TR: görüntüleme ve sohbet panoya yansır; süzgeçler ve grafikler', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  await orderSeller(page);
  const title = `Analitik ceket ${randomDigits(5)}`;
  const listingUrl = await publishFashion(page, title, ['SHIPPING']);

  const admin = await adminSession(browser, 'FINANCE');
  await admin.getByRole('link', { name: ta('nav.analytics') }).click();
  await expect(admin.getByRole('heading', { level: 1 })).toHaveText(ta('analytics.title'));
  await expect(admin.getByTestId('analytics-preset-30')).toHaveAttribute('aria-current', 'true');
  const views = await count(admin, 'kpi-views-value');
  const conversations = await count(admin, 'kpi-conversations-value');

  // Giriş yapmamış ziyaretçi ve telefonu doğrulanmış alıcı ilanı görür; alıcı satıcıya yazar.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(listingUrl);
  await expect(visitor.getByRole('heading', { level: 1, name: title })).toBeVisible();
  const buyer = await orderBuyer(browser);
  await buyer.goto(listingUrl);
  await buyer
    .getByTestId('contact-seller')
    .getByRole('button', { name: tm('messages.contactSend') })
    .click();
  await expect(buyer.getByTestId('conversation-thread')).toBeVisible();
  await visitor.context().close();
  await buyer.context().close();

  await expect
    .poll(
      async () => {
        await admin.reload();
        return {
          views: (await count(admin, 'kpi-views-value')) >= views + 2,
          conversations: (await count(admin, 'kpi-conversations-value')) >= conversations + 1,
        };
      },
      { timeout: 20_000 },
    )
    .toEqual({ views: true, conversations: true });
  // Aktif kullanıcı (bugün en az satıcı, alıcı ve görevli) ve huni.
  expect(await count(admin, 'kpi-activeUsersAvg-value')).toBeGreaterThan(0);
  await expect(admin.getByTestId('funnel-conversations')).toContainText(
    ta('analytics.metrics.conversations'),
  );

  // Grafik: üzerine gelince ipucu (önce değer, sonra gün); klavyeyle de.
  const chart = admin.getByTestId('chart-active-users');
  await chart.locator('svg').hover();
  await expect(admin.getByTestId('chart-active-users-tooltip')).toBeVisible();
  await chart.locator('svg').focus();
  await admin.keyboard.press('ArrowLeft');
  await expect(admin.getByTestId('chart-active-users-tooltip')).toBeVisible();

  // Dönem kısayolu: son 7 gün, tablo 7 satır.
  await admin.getByTestId('analytics-preset-7').click();
  await expect(admin.getByTestId('analytics-preset-7')).toHaveAttribute('aria-current', 'true');
  await admin.getByText(ta('analytics.table'), { exact: true }).click();
  await expect(admin.getByTestId('analytics-daily').locator('tbody tr')).toHaveCount(7);

  // Kategori kırılımı: alt kategoriye inilir, yol ve başlık güncellenir.
  const first = admin.getByTestId('analytics-category').getByRole('link').first();
  const name = ((await first.textContent()) ?? '').trim();
  await first.click();
  await expect(admin.getByTestId('analytics-path')).toContainText(name);
  await expect(admin.getByTestId('analytics-categories').getByRole('heading')).toHaveText(
    ta('analytics.categories.titleOf').replace('{name}', name),
  );
  await expect(admin.getByTestId('analytics-preset-7')).toHaveAttribute('aria-current', 'true');
  await admin
    .getByTestId('analytics-path')
    .getByRole('link', { name: ta('analytics.allCategories') })
    .click();
  await expect(admin.getByTestId('analytics-categories').getByRole('heading')).toHaveText(
    ta('analytics.categories.title'),
  );
  await admin.context().close();
});
