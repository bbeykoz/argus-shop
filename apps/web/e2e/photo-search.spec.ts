import { expect, test } from '@playwright/test';
import { ballPng, messages, orderSeller, publishFashion, randomDigits, WEB } from './support';

/** Rakip 3c (ADR-0124): kamera düğmesiyle aranan fotoğraf, gerçek modelle ilanını bulur. */
test('BG: fotoğrafla arama benzer ilanı getirir', async ({ page }) => {
  test.setTimeout(240_000);
  const t = messages('bg');
  const photo = ballPng();
  const title = `Червена топка ${randomDigits(6)}`;
  await orderSeller(page, 'BG');
  await publishFashion(page, title, ['SHIPPING'], 'BG', photo);

  await page.goto(`${WEB.BG}/bg`);
  const form = page.getByTestId('header-search');
  await expect(form.getByRole('button', { name: t('nav.photoSearch.label') })).toBeVisible();
  const input = form.getByTestId('photo-search-input');
  const panel = page.getByTestId('photo-search-panel');

  // Açılamayan dosya kutunun altında anlaşılır hata verir.
  await expect(async () => {
    await input.setInputFiles({
      name: 'bozuk.png',
      mimeType: 'image/png',
      buffer: Buffer.from('x'),
    });
    await expect(panel).toHaveText(new RegExp(t('nav.photoSearch.unreadable')), { timeout: 2000 });
  }).toPass();

  await input.setInputFiles({ name: 'rokla.png', mimeType: 'image/png', buffer: photo });
  await expect(page).toHaveURL(/like=[0-9a-f-]{36}/, { timeout: 60_000 });
  await expect(panel).toHaveCount(0);
  await expect(page.getByTestId('search-title')).toHaveText(t('search.photoTitle'));
  await expect(page.getByTestId('searched-photo')).toBeVisible();

  // İlanın fotoğrafı arka planda işlenir; aynı fotoğraf öbür ilanların önündedir. Test yeniden
  // denenirse ilk denemenin ilanı aynı fotoğrafla eşit puandadır, bu yüzden sıra ada değil öneke bakar.
  const cards = page.getByTestId('search-results').getByTestId('listing-card');
  await expect(async () => {
    await page.reload();
    await expect(cards.filter({ hasText: title })).toBeVisible({ timeout: 5000 });
  }).toPass({ timeout: 90_000 });
  await expect(cards.first()).toContainText('Червена топка');

  // Süresi dolmuş arama ne yapılacağını söyler.
  await page.goto(`${WEB.BG}/bg/tarsene?like=0190a000-0000-4000-8000-000000000001`);
  await expect(page.locator('main')).toContainText(
    messages('bg', 'listing')('errors.photoSearchExpired'),
  );
});
