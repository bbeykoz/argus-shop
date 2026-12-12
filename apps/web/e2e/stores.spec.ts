import { expect, test, type Page } from '@playwright/test';
import {
  accountNav,
  businessSeller,
  messages,
  orderBuyer,
  publishFashion,
  randomDigits,
  untilIndexed,
  WEB,
} from './support';

/**
 * Faz 8f (ADR-0057, ADR-0058): onaylı kurumsal satıcı mağazasını açar, e-pin bayisi paketini
 * kartla alır (geliştirme ödeme sayfası). Mağaza sayfası herkese açılır, ilanı "yalnızca
 * mağazalar" aramasında mağaza adıyla görünür, e-pin ilanını aylık doping kredisiyle öne çıkarır
 * (kredi yalnızca paketin kategorisinde). Davet koduyla katılan çalışan mağaza adına ilanları
 * görür; doping ve stok bağlantıları ona gösterilmez.
 */

const t = messages('tr');

/** Anında teslimli TR e-pin ilanı (kodsuz; kredi yalnızca paketin kategorisinde geçer). */
async function publishEpinTr(page: Page, title: string): Promise<void> {
  await page.getByTestId('nav-post-listing').click();
  await page.getByTestId('category-level').getByRole('button', { name: 'E-pin ve Oyun' }).click();
  await page
    .getByTestId('category-level')
    .getByRole('button', { name: 'E-pin', exact: true })
    .click();
  await page.getByLabel(t('wizard.details.titleLabel'), { exact: true }).fill(title);
  await page
    .getByLabel(t('wizard.details.descriptionLabel'), { exact: true })
    .fill('Platform üzerinden güvenli ödemeyle anında teslim.');
  await page
    .getByLabel('Teslimat', { exact: true })
    .selectOption({ label: 'Anında otomatik teslim' });
  await page.getByLabel('Oyun', { exact: true }).selectOption({ label: 'Valorant' });
  await page.getByLabel('Paket / tutar', { exact: true }).fill('1000 VP');
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=photos/);
  await page.getByTestId('step-next').click();
  await page.getByLabel(t('wizard.price.label'), { exact: true }).fill('125,00');
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=delivery/);
  await page.getByTestId('safe-payment').check();
  await page.getByTestId('step-next').click();
  await page.getByTestId('publish').click();
  await expect(page.getByTestId('published-notice')).toBeVisible();
}

test('TR: mağaza, kartla paket, mağaza sayfası, arama, doping kredisi ve çalışan', async ({
  browser,
}) => {
  test.setTimeout(360_000);
  const suffix = randomDigits(6);
  const owner = await businessSeller(browser, `E2E Galeri ${suffix} Ltd. Şti.`);

  // Mağazam: mağaza bilgileri (adres addan önerilir).
  await accountNav(owner, 'tr', 'store').click();
  await expect(owner.getByRole('heading', { level: 2, name: t('store.title') })).toBeVisible();
  const name = `Çağlar Oto ${suffix}`;
  const slug = `caglar-oto-${suffix}`;
  await owner.getByLabel(t('store.form.name'), { exact: true }).fill(name);
  await expect(owner.getByLabel(t('store.form.slug'), { exact: true })).toHaveValue(slug);
  await owner.getByLabel(t('store.form.city'), { exact: true }).fill('İstanbul');
  await owner.getByTestId('store-save').click();
  await expect(owner.getByText(t('store.saved'))).toBeVisible();
  await expect(owner.getByText(t('store.hiddenUntilPlan'))).toBeVisible();

  // E-pin bayisi paketi, 1 ay, kartla.
  await owner.getByTestId('store-choice-epinDealer-1').check();
  await owner.getByTestId('store-method-CARD').check();
  await expect(owner.getByTestId('store-buy')).toContainText('999,00');
  await owner.getByTestId('store-buy').click();
  await expect(owner.getByTestId('dev-payment')).toBeVisible();
  await expect(owner.getByTestId('dev-payment-amount')).toHaveText(/999,00/);
  await owner.getByTestId('dev-pay-success').click();
  await expect(owner.getByTestId('store-result')).toHaveText(t('store.result.PAID'));
  await expect(owner.getByTestId('store-credits')).toContainText('250,00');
  await expect(owner.getByTestId('store-purchase').first()).toHaveAttribute('data-status', 'PAID');

  // Herkese açık mağaza sayfası.
  await owner.getByTestId('store-public-link').click();
  await expect(owner).toHaveURL(`${WEB.TR}/tr/magaza/${slug}`);
  await expect(owner.getByTestId('store-name')).toHaveText(name);
  await expect(owner.getByTestId('store-badge')).toHaveText(t('storePage.badge'));

  // Mağazanın ilanı: "yalnızca mağazalar" aramasında mağaza adıyla.
  const title = `Lacivert blazer ${suffix}`;
  await publishFashion(owner, title, ['SHIPPING']);
  await owner.goto(`${WEB.TR}/tr/arama?q=${encodeURIComponent(title)}&store=1`);
  await expect(owner.getByTestId('filter-store')).toBeChecked();
  const card = owner.getByRole('article').filter({ hasText: title });
  await untilIndexed(owner, () => card.getByText(title));
  await expect(card.getByTestId('listing-card-store')).toHaveText(name);

  // E-pin ilanını doping kredisiyle öne çıkarma: para hareketi yok, kredi düşer.
  const epin = `Valorant 1000 VP ${suffix}`;
  await publishEpinTr(owner, epin);
  await owner.goto(`${WEB.TR}/tr/hesabim/ilanlar`);
  await owner
    .getByRole('listitem')
    .filter({ hasText: epin })
    .getByTestId('listing-promote-link')
    .click();
  await owner.getByTestId('promote-check-URGENT').check();
  await owner.getByTestId('promote-method-CREDIT').check();
  await owner.getByTestId('promote-submit').click();
  await expect(owner.getByTestId('promote-result')).toHaveText(t('promote.paid'));
  await expect(owner.getByTestId('promote-purchase').first()).toHaveAttribute(
    'data-status',
    'PAID',
  );
  await owner.goto(`${WEB.TR}/tr/hesabim/magaza`);
  await expect(owner.getByTestId('store-credits')).toContainText('171,00');

  // Ekip: davet kodu bir kez gösterilir.
  await owner.getByTestId('store-invite').click();
  const code = (await owner.getByTestId('invite-code').textContent())?.trim() ?? '';
  expect(code).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);

  // Çalışan katılır ve mağaza adına çalışır.
  const employee = await orderBuyer(browser);
  await accountNav(employee, 'tr', 'store').click();
  await employee.getByLabel(t('store.memberships.code'), { exact: true }).fill(code);
  await employee.getByTestId('store-join').click();
  await expect(employee.getByText(t('store.memberships.joined'))).toBeVisible();
  const membership = employee.getByTestId('store-membership').filter({ hasText: name });
  await membership.getByTestId('store-act-as').click();
  await expect(employee).toHaveURL(`${WEB.TR}/tr/hesabim/ilanlar`);
  await expect(employee.getByTestId('acting-banner')).toContainText(name);
  const row = employee.getByRole('listitem').filter({ hasText: title });
  await expect(row).toBeVisible();
  await expect(row.getByTestId('listing-promote-link')).toHaveCount(0);
  const epinRow = employee.getByRole('listitem').filter({ hasText: epin });
  await expect(epinRow).toBeVisible();
  await expect(epinRow.getByTestId('listing-stock-link')).toHaveCount(0);

  // Sahip ekibi görür.
  await owner.reload();
  await expect(owner.getByTestId('store-seats')).toContainText('1 / 3');
  await expect(owner.getByTestId('store-member')).toHaveCount(1);

  // Çalışan kendi hesabına döner.
  await employee.getByTestId('acting-stop').click();
  await expect(employee).toHaveURL(`${WEB.TR}/tr/hesabim/magaza`);
  await expect(employee.getByTestId('acting-banner')).toHaveCount(0);
  await employee.goto(`${WEB.TR}/tr/hesabim/ilanlar`);
  await expect(employee.getByRole('listitem').filter({ hasText: title })).toHaveCount(0);
});
