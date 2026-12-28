import { expect, test } from '@playwright/test';
import { messages, orderBuyer, randomDigits, storeWithProduct, WEB } from './support';

/** Rakip farkı 2 (ADR-0130): satıcı favorileyene özel fiyat verir, alıcı o fiyata ödemeye gider. */
const t = messages('tr');

test('TR: favorileyene özel fiyat, ilan sayfası ve ödeme', async ({ browser }) => {
  test.setTimeout(360_000);
  const suffix = randomDigits(6);
  const [{ owner, url }, buyer] = await Promise.all([
    storeWithProduct(browser, `Mira Butik ${suffix}`, `Keten ceket ${suffix}`),
    orderBuyer(browser),
  ]);
  await buyer.goto(url);
  await buyer.getByTestId('listing-actions').getByTestId('favorite-button').click();
  await expect(buyer.getByTestId('listing-actions').getByTestId('favorite-button')).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // Satıcı İlanlarım'dan girer; 1.250,50 ₺ fiyata yüzde 10 hazır indirim 1.125 ₺.
  await owner.goto(`${WEB.TR}/tr/hesabim/ilanlar`);
  await owner.getByTestId('listing-favorite-offer-link').first().click();
  await expect(owner.getByTestId('favorite-offer-audience')).toHaveText(
    t('favoriteOffer.audience', { count: 1 }),
  );
  await owner.getByTestId('favorite-offer-preset').nth(1).click();
  await expect(owner.getByTestId('favorite-offer-amount')).toHaveText(/1\.125,00/);
  await owner.getByTestId('favorite-offer-submit').click();
  const history = owner.getByTestId('favorite-offer-history');
  await expect(history.locator('li')).toHaveAttribute('data-status', 'LIVE');

  await buyer.goto(url);
  const offer = buyer.getByTestId('favorite-offer');
  await expect(offer.getByTestId('favorite-offer-amount')).toHaveText(/1\.125,00/);
  await offer.getByTestId('favorite-offer-accept').click();
  await expect(buyer.getByTestId('checkout-amount')).toHaveText(/1\.125,00/);
  await buyer.goto(`${WEB.TR}/tr/hesabim/favoriler`);
  await expect(buyer.getByTestId('favorite-offer-checkout')).toBeVisible();
  await expect(history).toBeVisible();
});
