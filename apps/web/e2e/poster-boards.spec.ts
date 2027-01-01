import { expect, test } from '@playwright/test';
import { messages, orderBuyer, publishCar, randomDigits, untilIndexed, WEB } from './support';

/** Camına as ve Birlikte seçelim (ADR-0143): afiş, kısa adres, favorilerden oylama, misafir oyu. */
test('TR: afişin karekodu ilanı açar; favoriler tek bağlantıda oylanır', async ({ browser }) => {
  test.setTimeout(300_000);
  const t = messages('tr');
  const run = randomDigits(6);
  const titles = [`Beyaz Clio ${run}`, `Gri Clio ${run}`];
  const seller = await orderBuyer(browser);
  for (const title of titles) await publishCar(seller, title, { km: '84500' });

  // Afiş: büyük yazı, karekod, fiyatı gizleme.
  await seller.goto(`${WEB.TR}/tr/hesabim/ilanlar`);
  await seller.getByTestId('listing-poster-link').first().click();
  const sheet = seller.getByTestId('poster-sheet');
  await expect(sheet.getByTestId('poster-headline')).toHaveText(t('poster.kind.sale'));
  await expect(sheet.getByTestId('poster-price')).toContainText('925.000');
  await seller.getByTestId('poster-price-toggle').uncheck();
  await expect(sheet.getByTestId('poster-price')).toHaveCount(0);
  await seller.getByTestId('poster-strips-toggle').uncheck();
  await expect(sheet.getByTestId('poster-strips')).toHaveCount(0);
  await expect(seller.getByTestId('poster-scans')).toHaveText('0');
  // Kâğıda yalnızca afiş çıkar, tek sayfa.
  await seller.emulateMedia({ media: 'print' });
  await expect(sheet).toBeVisible();
  await expect(seller.getByTestId('poster-print')).toBeHidden();
  await expect(seller.locator('header').first()).toBeHidden();
  await seller.emulateMedia({ media: 'screen' });

  const address = await sheet.locator('.poster-address').textContent();
  const path = new URL(`http://${address!.trim()}`).pathname;
  expect(path).toMatch(/^\/i\/\d+$/);
  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  await guest.goto(`${WEB.TR}${path}`);
  await expect(guest).toHaveURL(/\/tr\/ilan\//);
  await expect(guest.getByRole('heading', { level: 1 })).toHaveText(new RegExp(run));
  await seller.reload();
  await expect(seller.getByTestId('poster-scans')).toHaveText('1');
  await guest.goto(`${WEB.TR}/i/999999999`);
  await expect(guest).toHaveURL(/\/tr\/?$/);

  // Kararsız alıcı iki ilanı favoriler ve oylama açar.
  const buyer = await orderBuyer(browser);
  await buyer.goto(`${WEB.TR}/tr/vasita/otomobil?q=${run}`);
  await untilIndexed(buyer, () => buyer.getByTestId('search-results').getByText(titles[1]!));
  await untilIndexed(buyer, () => buyer.getByTestId('search-results').getByText(titles[0]!));
  const results = buyer.url();
  for (const title of titles) {
    await buyer.goto(results);
    await buyer.getByTestId('search-results').getByText(title).first().click();
    const heart = buyer.getByTestId('listing-actions').getByTestId('favorite-button');
    await heart.click();
    await expect(heart).toHaveAttribute('aria-pressed', 'true');
  }
  await buyer.goto(`${WEB.TR}/tr/hesabim/favoriler`);
  await buyer.getByTestId('board-open').click();
  const picker = buyer.getByTestId('board-picker');
  for (const box of await picker.getByRole('checkbox').all()) await box.check();
  await picker.getByTestId('board-title-input').fill('Yeni arabamız');
  await picker.getByTestId('board-create').click();
  await expect(buyer).toHaveURL(/\/tr\/birlikte-secelim\/[\w-]{16}$/);
  await expect(buyer.getByRole('heading', { level: 1 })).toHaveText('Yeni arabamız');
  await expect(buyer.getByTestId('board-item')).toHaveCount(2);

  // Üye olmayan arkadaş adını yazıp oy verir, sonra değiştirir.
  await guest.goto(buyer.url());
  const card = guest.getByTestId('board-item').filter({ hasText: titles[0]! });
  await card.getByTestId('board-vote-MAYBE').click();
  await guest.getByTestId('board-name').fill('Elif');
  await guest.getByTestId('board-name-save').click();
  await expect(card.getByTestId('board-vote')).toContainText('Elif');
  await card.getByTestId('board-vote-LOVE').click();
  await expect(card.getByTestId('board-leader')).toBeVisible();
  await expect(card.getByTestId('board-vote-LOVE')).toHaveAttribute('aria-pressed', 'true');

  // Sahibi de aynısını seçince herkes aynı fikirde.
  await buyer.reload();
  await buyer
    .getByTestId('board-item')
    .filter({ hasText: titles[0]! })
    .getByTestId('board-vote-LOVE')
    .click();
  await buyer.getByTestId('board-name-save').click();
  await expect(buyer.getByTestId('board-agreed')).toContainText(titles[0]!);

  // Silinen oylamanın bağlantısı açılmaz.
  await buyer.goto(`${WEB.TR}/tr/hesabim/favoriler`);
  buyer.on('dialog', (dialog) => dialog.accept());
  await buyer.getByTestId('board-delete').click();
  await expect(buyer.getByTestId('my-board')).toHaveCount(0);
  await guest.reload();
  await expect(guest.getByTestId('board-gone')).toBeVisible();
});
