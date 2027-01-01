import { expect, test } from '@playwright/test';
import { messages, publishFashion, randomDigits, storeWithProduct, WEB } from './support';

/**
 * Kombin yap (ADR-0145): mağaza ürününden kombine geçilir, parça sabitlenir, kombin bağlantıyla
 * aynen açılır ve ziyaretçi hepsini tek düğmeyle sepete atar.
 */

const t = messages('tr');

test('TR: ürün sayfasından kombin, paylaşım ve tek düğmeyle sepet', async ({ browser }) => {
  test.setTimeout(420_000);
  const suffix = randomDigits(6);
  const top = `Keten gömlek ${suffix}`;
  const bottom = `Keten pantolon ${suffix}`;
  const { owner } = await storeWithProduct(browser, `Nehir Butik ${suffix}`, `Abiye ${suffix}`);
  const topUrl = await publishFashion(owner, top, ['SHIPPING'], 'TR', undefined, 'kadin gomlek');
  const bottomUrl = await publishFashion(
    owner,
    bottom,
    ['SHIPPING'],
    'TR',
    undefined,
    'kadin pantolon',
  );

  const guest = await (await browser.newContext()).newPage();
  const idOf = (url: string) => /[0-9a-f-]{36}$/.exec(new URL(url).pathname)![0];
  await guest.goto(topUrl);
  await guest.getByTestId('outfit-link').click();
  const rows = guest.getByTestId('outfit-rows');
  // İki ürün de aramaya birkaç saniye sonra girer; bağlantıdaki parça her zaman başta.
  await expect(async () => {
    await guest.goto(
      `${WEB.TR}/tr/kombin-yap?for=women&top=${idOf(topUrl)}&bottom=${idOf(bottomUrl)}`,
    );
    await expect(rows.getByTestId('outfit-bottom')).toBeVisible({ timeout: 2_000 });
    await expect(rows.getByTestId('outfit-top')).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await expect(rows.getByTestId('outfit-top')).toContainText(top);
  await expect(rows.getByTestId('outfit-bottom')).toContainText(bottom);

  // Sabitlenen parçalar karıştırınca yerinde kalır.
  for (const slot of ['top', 'bottom']) {
    await guest.getByTestId(`outfit-${slot}-lock`).click();
    await expect(guest.getByTestId(`outfit-${slot}-lock`)).toHaveAttribute('aria-pressed', 'true');
  }
  await guest.getByTestId('outfit-shuffle').click();
  await expect(rows.getByTestId('outfit-top')).toHaveAttribute('data-listing', idOf(topUrl));
  await expect(guest).toHaveURL(new RegExp(`bottom=${idOf(bottomUrl)}`));

  // Diğer testlerin ürünleri seçenek isteyebilir: kombinde bu iki parça kalsın.
  for (const slot of ['outer', 'extra']) {
    const toggle = guest.getByTestId(`outfit-${slot}-toggle`);
    if (await toggle.count()) await toggle.click();
  }
  await guest.reload();
  await expect(rows.getByTestId('outfit-top')).toHaveAttribute('data-listing', idOf(topUrl));
  await expect(guest.getByTestId('outfit-total')).toBeVisible();
  await guest.getByTestId('outfit-buy').click();
  await guest.getByTestId('outfit-add').click();
  await expect(guest.getByTestId('outfit-added')).toHaveText(t('outfits.bag.added'));
  await guest.goto(`${WEB.TR}/tr/sepet`);
  await expect(guest.getByText(top).first()).toBeVisible();
  await expect(guest.getByText(bottom).first()).toBeVisible();
});
