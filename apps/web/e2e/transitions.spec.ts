import { expect, test, type Page } from '@playwright/test';
import {
  PASSWORD,
  publishFashion,
  randomDigits,
  registerAndLogin,
  uniqueEmail,
  untilIndexed,
  verifyPhone,
  WEB,
} from './support';

/** Sayfadaki görsel geçişlerin sözde öğelerini toplar; `flights` uçan kapakların adıdır. */
async function watchTransitions(page: Page) {
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { transitions: seen });
    const start = document.startViewTransition?.bind(document);
    if (!start) return;
    document.startViewTransition = (options) => {
      const transition = start(options);
      transition.ready.then(
        () => {
          for (const animation of document.getAnimations()) {
            const pseudo = (animation.effect as KeyframeEffect | null)?.pseudoElement;
            if (pseudo) seen.push(pseudo);
          }
        },
        () => undefined,
      );
      return transition;
    };
  });
  return () =>
    page.evaluate(() =>
      (window as unknown as { transitions: string[] }).transitions
        .filter((name) => name.startsWith('::view-transition-group(morph-'))
        .map((name) => name.slice('::view-transition-group('.length, -1)),
    );
}

test('TR: oyun afişi oyun sayfasındaki yerine uçar', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const flights = await watchTransitions(page);
  await page.goto(`${WEB.TR}/tr/kesfet/oyun`);
  // Popüler oyun sayfada üç kez durur (yelpaze, popülerler, duvar); yalnızca tıklanan uçar.
  await page.getByTestId('games-popular').locator('a[href$="/valorant"]').click();
  await expect(page.getByTestId('game-hub')).toBeVisible();
  await expect.poll(flights).toEqual(['morph-game-valorant']);
});

test('TR: hareketi azaltan ziyaretçide afiş uçmaz', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const flights = await watchTransitions(page);
  await page.goto(`${WEB.TR}/tr/kesfet/oyun`);
  await page.getByTestId('games-popular').locator('a[href$="/valorant"]').click();
  await expect(page.getByTestId('game-hub')).toBeVisible();
  expect(await flights()).toEqual([]);
});

test('TR: ikinci el kartının kapağı ilanın büyük görseline uçar', async ({ page }) => {
  test.setTimeout(180_000);
  await registerAndLogin(page, WEB.TR, 'tr', {
    email: uniqueEmail('e2e-gecis'),
    password: PASSWORD,
    displayName: 'Deniz',
  });
  const subscriber = `537${randomDigits(7)}`;
  await verifyPhone(page, 'tr', `0${subscriber}`, `+90${subscriber}`);
  const title = `Kadife ceket ${randomDigits(6)}`;
  await publishFashion(page, title, ['SHIPPING']);

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const flights = await watchTransitions(page);
  await page.goto(`${WEB.TR}/tr/arama?q=${encodeURIComponent(title)}`);
  const card = page.getByTestId('search-results').getByTestId('listing-card').first();
  await untilIndexed(page, () => page.getByTestId('search-results').getByText(title));
  await card.click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect.poll(async () => (await flights()).length).toBe(1);
  expect((await flights())[0]).toMatch(/^morph-listing-[0-9a-f-]+$/);
});
