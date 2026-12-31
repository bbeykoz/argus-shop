import { expect, test } from '@playwright/test';
import { API, messages, WEB } from './support';

interface Game {
  readonly value: string;
  readonly name: string;
  readonly count: number | null;
}

test('TR: Tüm Oyunlar duvarı yazdıkça süzülür, Enter en yakın oyunu açar', async ({ page }) => {
  await page.goto(`${WEB.TR}/tr/kesfet/oyun`);
  const wall = page.getByTestId('game-wall');
  const tiles = wall.locator('[data-game]:visible');
  expect(await tiles.count()).toBeGreaterThan(100);
  await expect(page.getByTestId('games-popular')).toBeVisible();

  const input = page.getByTestId('game-search').getByRole('searchbox');
  // Baş harfler de olur; popülerler ve harf çubuğu süzerken kapanır.
  await input.fill('lol');
  await expect(tiles).toHaveCount(1);
  await expect(tiles.first()).toHaveAttribute('data-game', 'league-of-legends');
  await expect(page.getByTestId('games-popular')).toBeHidden();

  await input.fill('metin2');
  await expect(tiles).toHaveCount(2);
  await input.press('Enter');
  await expect(page).toHaveURL(/\/tr\/e-pin-ve-oyun\/metin2$/);
});

test('TR: afişlerin sahnesi gerçekten çizilir, yelpaze aramanın üstüne binmez', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`${WEB.TR}/tr/kesfet/oyun`, { waitUntil: 'networkidle' });
  const empty = await page
    .locator('.game-poster-scene use')
    .evaluateAll(
      (uses) => uses.filter((use) => (use as SVGUseElement).getBBox().width === 0).length,
    );
  expect(empty).toBe(0);
  const form = (await page.getByTestId('game-search').boundingBox())!;
  const cards = await page
    .getByTestId('game-fan')
    .locator('li')
    .evaluateAll((items) => items.map((item) => item.getBoundingClientRect().left));
  expect(Math.min(...cards)).toBeGreaterThanOrEqual(form.x + form.width);
});

test('TR: olmayan oyun ilanlarda aranır', async ({ page }) => {
  await page.goto(`${WEB.TR}/tr/kesfet/oyun`);
  await page.getByTestId('game-search').getByRole('searchbox').fill('yokböylebiroyun');
  const none = page.getByTestId('games-none');
  await expect(none).toBeVisible();
  await expect(none.getByRole('link')).toHaveAttribute('href', /\/tr\/arama\?category=.+&q=yok/);
  await page.getByTestId('game-search').getByRole('searchbox').press('Enter');
  // Arama, kategoriyi yola taşır.
  await expect(page).toHaveURL(/\/tr\/e-pin-ve-oyun\?q=yok/);
});

test('TR: afişteki sayı oyun sayfasının toplamıyla aynı', async ({ page, request }) => {
  const headers = { 'X-Argus-Market': 'TR', 'X-Argus-Locale': 'tr' };
  const { items } = (await (await request.get(`${API}/v1/games`, { headers })).json()) as {
    items: Game[];
  };
  const tree = (await (await request.get(`${API}/v1/categories`, { headers })).json()) as {
    id: string;
    key: string;
  }[];
  const digital = tree.find((node) => node.key === 'digital')!;
  for (const value of ['valorant', 'metin2', 'zula']) {
    const search = await request.get(
      `${API}/v1/search?category=${digital.id}&a.game=${value}&size=1`,
      { headers },
    );
    const { total } = (await search.json()) as { total: { value: number } | number };
    expect(items.find((game) => game.value === value)?.count, value).toBe(
      typeof total === 'number' ? total : total.value,
    );
  }
  await page.goto(`${WEB.TR}/tr/kesfet/oyun`);
  await expect(page.getByTestId('world-strip').getByRole('link')).toHaveCount(15);
});

test.describe('JavaScript kapalı', () => {
  test.use({ javaScriptEnabled: false });
  test('bütün oyunlar bağlantı, arama formu ilanlarda arar', async ({ page }) => {
    await page.goto(`${WEB.TR}/tr/kesfet/oyun`);
    expect(await page.getByTestId('game-wall').locator('a').count()).toBeGreaterThan(100);
    await page.getByTestId('game-letters').getByRole('link', { name: 'V', exact: true }).click();
    await expect(page).toHaveURL(/#oyun-valorant$/);
    await page.getByTestId('game-search').getByRole('searchbox').fill('valorant');
    await page.getByTestId('game-search').getByRole('button').click();
    await expect(page).toHaveURL(/\/tr\/e-pin-ve-oyun\?q=valorant$/);
  });
});

test.describe('telefon, JavaScript kapalı', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  test('duvar 18 oyunla açılır; "tümünü göster" ve harfler hepsini açar', async ({ page }) => {
    await page.goto(`${WEB.TR}/tr/kesfet/oyun`);
    const tiles = page.getByTestId('game-wall').locator('[data-game]:visible');
    const more = page.getByTestId('game-wall-more');
    await expect(tiles).toHaveCount(18);
    await more.click();
    await expect(more).toBeHidden();
    expect(await tiles.count()).toBeGreaterThan(100);

    await page.goto(`${WEB.TR}/tr/kesfet/oyun`);
    await page.getByTestId('game-letters').getByRole('link', { name: 'V', exact: true }).click();
    await expect(page.locator('#oyun-valorant')).toBeInViewport();
  });
});

test('telefon: katlı duvarda gizli oyun da süzülür', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${WEB.TR}/tr/kesfet/oyun`);
  const tiles = page.getByTestId('game-wall').locator('[data-game]:visible');
  await expect(async () => {
    await page.getByTestId('game-search').getByRole('searchbox').fill('valorant');
    await expect(tiles).toHaveCount(1, { timeout: 1000 });
  }).toPass();
  await expect(page.getByTestId('game-wall-more')).toBeHidden();
});

for (const width of [320, 360, 1024, 1280]) {
  test(`TR ${width}px: yelpaze sayfayı yana kaydırmaz, aramanın üstüne binmez`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${WEB.TR}/tr/kesfet/oyun`);
    const rects = await page
      .getByTestId('game-fan')
      .locator('li')
      .evaluateAll((items) =>
        items.map((item) => {
          const { left, right, top } = item.getBoundingClientRect();
          return { left, right, top };
        }),
      );
    const form = (await page.getByTestId('game-search').boundingBox())!;
    expect(Math.min(...rects.map((r) => r.left))).toBeGreaterThanOrEqual(0);
    expect(Math.max(...rects.map((r) => r.right))).toBeLessThanOrEqual(width);
    // Geniş ekranda yanında, dar ekranda altında.
    const beside = Math.min(...rects.map((r) => r.left)) >= form.x + form.width;
    const below = Math.min(...rects.map((r) => r.top)) >= form.y + form.height;
    expect(beside || below).toBe(true);
  });
}

for (const [market, locale, path, width] of [
  ['TR', 'tr', 'kesfet/oyun', 390],
  ['BG', 'bg', 'razgledai/igri', 390],
  ['BG', 'bg', 'razgledai/igri', 1440],
] as const) {
  test(`${market} ${width}px: ad afişten taşmaz, sayfa yana kaymaz`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${WEB[market]}/${locale}/${path}`);
    await expect(
      page.getByRole('heading', { name: messages(locale)('games.all'), exact: true }),
    ).toBeVisible();
    const overflowing = await page.locator('.game-poster-title').evaluateAll((titles) =>
      titles
        .filter((title) => {
          const poster = title.parentElement!.getBoundingClientRect();
          return (
            title.scrollWidth > title.clientWidth + 1 || title.clientHeight > poster.height * 0.6
          );
        })
        .map((title) => title.textContent),
    );
    expect(overflowing).toEqual([]);
    const [scroll, client] = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      document.documentElement.clientWidth,
    ]);
    expect(scroll).toBeLessThanOrEqual(client!);
  });
}

test('TR: ilanı olmayan oyunun sayfası açılır ama dizine girmez', async ({ page, request }) => {
  const headers = { 'X-Argus-Market': 'TR', 'X-Argus-Locale': 'tr' };
  const { items } = (await (await request.get(`${API}/v1/games`, { headers })).json()) as {
    items: Game[];
  };
  const empty = items.find((game) => game.count === 0)!;
  await page.goto(`${WEB.TR}/tr/e-pin-ve-oyun/${empty.value}`);
  await expect(page.getByTestId('category-title')).toHaveText(empty.name);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await expect(page.getByTestId('game-tiles').getByRole('link')).toHaveCount(1);
  const sitemap = await (await request.get(`${WEB.TR}/sitemaps/tr/categories.xml`)).text();
  expect(sitemap).toContain('/tr/e-pin-ve-oyun<');
  expect(sitemap).not.toContain(`/tr/e-pin-ve-oyun/${empty.value}<`);
});

test('TR: sunucu sayfası sunucunun adını başlıkta ve yolda taşır', async ({ page }) => {
  await page.goto(`${WEB.TR}/tr/e-pin-ve-oyun/metin2-pvp/ahir2`);
  await expect(page.getByTestId('category-title')).toHaveText('Metin2 PvP Ahir2');
  await expect(page).toHaveTitle(/Metin2 PvP Ahir2/);
  const crumbs = page.getByRole('navigation', { name: messages('tr')('search.breadcrumb') });
  await expect(crumbs.getByRole('link', { name: 'Metin2 PvP', exact: true })).toHaveAttribute(
    'href',
    /\/tr\/e-pin-ve-oyun\/metin2-pvp$/,
  );
});

for (const [market, path, width] of [
  ['TR', 'tr/e-pin-ve-oyun/valorant', 390],
  ['TR', 'tr/e-pin-ve-oyun/valorant', 1440],
  ['BG', null, 390],
] as const) {
  test(`${market} ${width}px: oyun sayfası yana kaymaz, süzgeçler bağlantı`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    if (path) {
      await page.goto(`${WEB[market]}/${path}`);
    } else {
      await page.goto(`${WEB.BG}/bg/razgledai/igri`);
      const tile = page.getByTestId('game-wall').locator('[data-game="valorant"] a');
      await page.goto(new URL((await tile.getAttribute('href'))!, page.url()).href);
    }
    const locale = market === 'TR' ? 'tr' : 'bg';
    await expect(page.getByTestId('game-hub')).toBeVisible();
    const search = page.getByRole('searchbox', {
      name: messages(locale)('games.page.search').replace('{game}', 'Valorant'),
    });
    await expect(search.locator('visible=true')).toHaveCount(1);
    const [scroll, client] = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      document.documentElement.clientWidth,
    ]);
    expect(scroll).toBeLessThanOrEqual(client!);
    const chip = page.getByTestId('game-chips').locator('[data-chip="safePay"]');
    await chip.click();
    await expect(chip).toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('game-hub')).toBeVisible();
    await chip.click();
    await expect(chip).not.toHaveAttribute('aria-current', 'true');
  });
}

test('Bulgarca duvar Kiril yazımla da süzülür', async ({ page }) => {
  await page.goto(`${WEB.BG}/bg/razgledai/igri`);
  await page.getByTestId('game-search').getByRole('searchbox').fill('валорант');
  await expect(page.getByTestId('game-wall').locator('[data-game]:visible')).toHaveCount(1);
});
