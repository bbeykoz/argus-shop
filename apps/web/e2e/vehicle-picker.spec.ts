import { expect, test } from '@playwright/test';
import {
  messages,
  PASSWORD,
  publishCar,
  randomDigits,
  registerAndLogin,
  uniqueEmail,
  untilIndexed,
  verifyPhone,
  WEB,
} from './support';

/** Giydirme b3: marka → seri → model seçimi, araç çubuğu ve paylaşılabilir adres. */
test('TR: BMW → 3 Serisi → 320i; km ve beygir aralığı; adres başka tarayıcıda da açılır', async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  await registerAndLogin(page, WEB.TR, 'tr', {
    email: uniqueEmail('e2e-arac-tr'),
    password: PASSWORD,
    displayName: 'Deniz',
  });
  const subscriber = `536${randomDigits(7)}`;
  await verifyPhone(page, 'tr', `0${subscriber}`, `+90${subscriber}`);
  const digits = randomDigits(6);
  const title = `Seçici testi 320i ${digits}`;
  await publishCar(page, title, {
    km: '123.457',
    brand: 'BMW',
    series: '3 Serisi',
    model: '320i',
    power: '173',
  });
  await page.goto(`${WEB.TR}/tr/vasita/otomobil?q=${digits}`);
  await untilIndexed(page, () => page.getByTestId('search-results').getByText(title));

  // Vasıta girişi: seçici adım adım açılır, gösterge uyan ilanları sayar.
  await page.goto(`${WEB.TR}/tr/vasita`);
  const finder = page.getByTestId('vehicle-finder');
  await expect(finder.getByLabel('Seri', { exact: true })).toBeDisabled();
  const all = await finder.getByTestId('finder-count').textContent();
  await finder.getByLabel('Marka', { exact: true }).selectOption({ label: 'BMW' });
  await finder.getByLabel('Seri', { exact: true }).selectOption({ label: '3 Serisi' });
  await finder.getByLabel('Model', { exact: true }).selectOption({ label: '320i' });
  await expect(finder.getByTestId('finder-count')).not.toHaveText(all!);
  await expect(finder.getByTestId('finder-count')).not.toHaveText('0');
  await finder.getByTestId('finder-submit').click();
  await expect(page).toHaveURL(`${WEB.TR}/tr/vasita/otomobil/bmw/3-series/320i`);
  await expect(page.getByTestId('category-title')).toHaveText('BMW 3 Serisi 320i');
  await expect(page.getByTestId('category-tree').getByText('3 Serisi')).toBeVisible();

  // Araç çubuğu: kilometre ve beygir aralığı.
  const range = async (id: string, min: string, max: string) => {
    await page.getByTestId(`toolbar-${id}`).click();
    const panel = page.getByTestId(`toolbar-panel-${id}`);
    await panel.getByTestId(`range-${id}-min`).fill(min);
    await panel.getByTestId(`range-${id}-max`).fill(max);
    await panel.getByTestId('panel-apply').click();
    await expect(page.getByTestId(`active-${id}`)).toBeVisible();
  };
  await range('km', '123.400', '123.500');
  await range('powerHp', '170', '175');
  await expect(page.getByTestId('search-results').getByText(title)).toBeVisible();

  const guest = await browser.newPage();
  await guest.goto(page.url());
  await expect(guest.getByTestId('search-results').getByText(title)).toBeVisible();
  await guest.close();

  // Aralık kalkınca marka ve seri kalır; ağaçtan seriye dönülür.
  await page.getByTestId('active-powerHp').click();
  await expect(page.getByTestId('active-powerHp')).toHaveCount(0);
  await expect(page).toHaveURL(/\/bmw\/3-series\/320i\?/);
  await page.getByTestId('category-tree').getByRole('link', { name: '3 Serisi' }).click();
  await expect(page).toHaveURL(/\/bmw\/3-series\?/);
});

test('eski marka/seri adresi açılır; marka duvarında kısaltmayla aranır', async ({ page }) => {
  await page.goto(`${WEB.TR}/tr/vasita/otomobil/renault/clio`);
  await expect(page.getByTestId('category-title')).toHaveText('Renault Clio');

  await page.goto(`${WEB.TR}/tr/vasita/otomobil`);
  const wall = page.getByTestId('brand-wall');
  await wall.getByTestId('brand-search').fill('vw');
  await expect(wall.getByTestId('pick-volkswagen')).toBeVisible();
  await expect(wall.getByTestId('pick-bmw')).toHaveCount(0);
  await wall.getByTestId('pick-volkswagen').click();
  await expect(page).toHaveURL(`${WEB.TR}/tr/vasita/otomobil/volkswagen`);
});

test('BG: seçici ve marka duvarı Bulgarca; Kiril yazımla marka bulunur', async ({ page }) => {
  const t = messages('bg');
  await page.goto(`${WEB.BG}/bg/prevozni-sredstva`);
  const finder = page.getByTestId('vehicle-finder');
  await expect(finder.getByRole('heading', { name: t('search.finder.title') })).toBeVisible();
  await finder.getByLabel('Марка', { exact: true }).selectOption({ label: 'BMW' });
  await finder.getByLabel('Серия', { exact: true }).selectOption({ label: 'Серия 3' });
  await finder.getByTestId('finder-submit').click();
  await expect(page).toHaveURL(`${WEB.BG}/bg/prevozni-sredstva/avtomobili/bmw/3-series`);
  await expect(page.getByTestId('category-title')).toHaveText('BMW Серия 3');

  await page.goto(`${WEB.BG}/bg/prevozni-sredstva/avtomobili`);
  const wall = page.getByTestId('brand-wall');
  await wall.getByTestId('brand-search').fill('бмв');
  await expect(wall.getByTestId('pick-bmw')).toBeVisible();
});
