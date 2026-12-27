import { expect, test } from '@playwright/test';
import { messages, WEB } from './support';

/** Vitrin 1 (ADR-0115): ana sayfanın kayan afişi. */

test('TR: afişler okla ve noktayla gezilir, durdurulur, düğmesi bölümüne götürür', async ({
  page,
}) => {
  const t = messages('tr');
  await page.goto(`${WEB.TR}/tr`);
  const hero = page.getByTestId('home-hero');
  await expect(hero).toBeVisible();
  await expect(hero.getByTestId('hero-slide-deals')).toBeInViewport();
  await expect(
    hero.getByRole('heading', { name: t('hero.slides.deals.title'), exact: true }),
  ).toBeVisible();

  await hero.getByTestId('hero-pause').click();
  await expect(hero).toHaveAttribute('data-paused', 'true');
  await hero.getByTestId('hero-next').click();
  await expect(hero.getByTestId('hero-slide-classifieds')).toBeInViewport({ ratio: 0.9 });
  await expect(hero.getByTestId('hero-dot').nth(1)).toHaveAttribute('aria-current', 'true');
  await hero.getByTestId('hero-dot').nth(2).click();
  const games = hero.getByTestId('hero-slide-games');
  await expect(games).toBeInViewport({ ratio: 0.9 });
  await games.getByTestId('hero-cta').click();
  await expect(page).toHaveURL(/\/tr\/kesfet\/oyun$/);
});

test('BG telefon: afiş Bulgarca, sayfa yana taşmaz', async ({ page }) => {
  const t = messages('bg');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${WEB.BG}/bg`);
  const slide = page.getByTestId('hero-slide-deals');
  await expect(
    slide.getByRole('heading', { name: t('hero.slides.deals.title'), exact: true }),
  ).toBeVisible();
  // Metin ve düğme afişin içinde kalır.
  const [box, cta] = await Promise.all([
    slide.boundingBox(),
    slide.getByTestId('hero-cta').boundingBox(),
  ]);
  expect(cta!.y + cta!.height).toBeLessThanOrEqual(box!.y + box!.height);
  // Durdur düğmesi ürün kartlarının altında kalmaz.
  await page.getByTestId('hero-pause').click();
  await expect(page.getByTestId('home-hero')).toHaveAttribute('data-paused', 'true');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
});
