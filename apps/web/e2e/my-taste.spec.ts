import { expect, test } from '@playwright/test';
import { messages, orderBuyer, publishFashion, randomDigits, untilIndexed, WEB } from './support';

/** Göze çarpanlar 10 (ADR-0150): bedenlerim, ana sayfada gizleme ve hikâye kartı. */

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

test('TR: bedenini kaydeden tek dokunuşla süzer, pencere seçimi hatırlar', async ({ page }) => {
  const t = messages('tr', 'web');
  await page.goto(`${WEB.TR}/tr/kesfet/ikinci-el`);
  const strip = page.getByTestId('my-sizes');
  await expect(strip).toContainText(t('mySizes.invite'));
  await strip.getByTestId('my-sizes-open').click();
  const dialog = page.getByTestId('my-sizes-dialog');
  await dialog.getByTestId('my-size-womenClothing-m').click();
  await dialog.getByTestId('my-size-womenClothing-l').click();
  await dialog.getByTestId('my-sizes-save').click();
  await expect(dialog).toBeHidden();
  const link = strip.getByTestId('my-sizes-womenClothing');
  await expect(link).toContainText('M, L');
  await link.click();
  await expect(page).toHaveURL(/\/tr\/moda\/kadin\?.*beden=/);

  const toggle = page.getByTestId('my-sizes-toggle');
  await expect(toggle).toHaveAttribute('aria-current', 'true');
  await toggle.click();
  await expect(page).not.toHaveURL(/beden=/);
  await expect(toggle).not.toHaveAttribute('aria-current', 'true');

  await page.getByTestId('my-sizes-open').click();
  await expect(dialog.getByTestId('my-size-womenClothing-m')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await dialog.getByTestId('my-size-womenClothing-m').click();
  await dialog.getByTestId('my-size-womenClothing-l').click();
  await dialog.getByTestId('my-sizes-save').click();
  await expect(toggle).toHaveCount(0);
});

test('TR: ana sayfada gizlenen ürün yenileyince de görünmez; hikâye kartı çizilir', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const t = messages('tr', 'web');
  const page = await orderBuyer(browser);
  const title = `Hikâyelik ceket ${randomDigits(6)}`;
  const url = await publishFashion(page, title, ['PICKUP']);

  // Hikâye kartı: görsel pencere açılınca gelir, 1080×1920 PNG'dir, indirilebilir.
  await page.getByTestId('story-open').click();
  const dialog = page.getByTestId('story-dialog');
  await expect(dialog.getByTestId('story-image')).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByTestId('story-download')).toHaveAttribute(
    'download',
    /^argus-\d+\.png$/,
  );
  await expect(dialog.getByTestId('story-whatsapp')).toHaveAttribute(
    'href',
    /^https:\/\/wa\.me\/\?text=/,
  );
  const id = /[0-9a-f-]{36}$/.exec(new URL(url).pathname)![0];
  for (const locale of ['tr', 'bg', 'en']) {
    const card = await page.request.get(`${WEB.TR}/share/${locale}/story/${id}.png`);
    expect(card.status(), locale).toBe(200);
    expect(card.headers()['content-type']).toBe('image/png');
    const body = await card.body();
    expect(body.subarray(0, 4).equals(PNG)).toBe(true);
    expect([body.readUInt32BE(16), body.readUInt32BE(20)]).toEqual([1080, 1920]);
  }
  const missing = await page.request.get(
    `${WEB.TR}/share/tr/story/0193a5b2-7c1e-7f00-8a00-000000000001.png`,
  );
  expect(missing.status()).toBe(404);

  // Ana sayfadaki "gösterme" menüsü.
  await page.goto(`${WEB.TR}/tr?sec=1`);
  const latest = page.getByTestId('home-latest');
  await untilIndexed(page, () => latest.getByText(title));
  await latest.getByRole('button', { name: t('hidden.menu').replace('{title}', title) }).click();
  await latest.getByTestId('card-hide-listing').filter({ visible: true }).click();
  await expect(latest.getByText(title)).toHaveCount(0);
  await latest.getByTestId('card-hidden-undo').click();
  await expect(latest.getByText(title)).toBeVisible();
  await latest.getByRole('button', { name: t('hidden.menu').replace('{title}', title) }).click();
  await latest.getByTestId('card-hide-listing').filter({ visible: true }).click();
  await page.reload();
  await expect(latest).toBeVisible();
  await expect(latest.getByText(title)).toHaveCount(0);
  await page.getByTestId('hidden-reset').click();
  await expect(latest.getByText(title)).toBeVisible();
});
