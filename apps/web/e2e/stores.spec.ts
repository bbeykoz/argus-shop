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
  await page.getByLabel('Oyun / platform', { exact: true }).selectOption({ label: 'Valorant' });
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

test('TR: mağaza kartı, takip, mağaza sayfası sekmeleri, mağaza içi arama ve çipler', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const suffix = randomDigits(6);
  const owner = await businessSeller(browser, `E2E Butik ${suffix} Ltd. Şti.`);
  const name = `Lale Butik ${suffix}`;
  const slug = `lale-butik-${suffix}`;
  await accountNav(owner, 'tr', 'store').click();
  await owner.getByLabel(t('store.form.name'), { exact: true }).fill(name);
  await owner.getByTestId('store-save').click();
  await expect(owner.getByText(t('store.saved'))).toBeVisible();
  await owner.getByTestId('store-choice-epinDealer-1').check();
  await owner.getByTestId('store-method-CARD').check();
  await owner.getByTestId('store-buy').click();
  await owner.getByTestId('dev-pay-success').click();
  await expect(owner.getByTestId('store-result')).toHaveText(t('store.result.PAID'));
  const title = `Saten elbise ${suffix}`;
  const second = `Yün kaban ${suffix}`;
  await publishFashion(owner, title, ['SHIPPING']);
  await publishFashion(owner, second, ['SHIPPING']);

  // Mağaza araması: ilk satırda mağaza adı ve tik; çip adresi değiştirir ve kapanır.
  const buyer = await orderBuyer(browser);
  await buyer.goto(`${WEB.TR}/tr/arama?q=${encodeURIComponent(title)}&store=1`);
  const card = buyer.locator('[data-store-card]').filter({ hasText: title });
  await untilIndexed(buyer, () => card.getByText(title));
  await expect(card.getByTestId('listing-card-store')).toHaveText(name);
  await expect(card.getByTestId('verified-tick')).toBeVisible();
  // Yorumu olmayan mağazada puan satırı çizilmez.
  await expect(card.getByTestId('store-card-rating')).toHaveCount(0);
  await buyer.getByTestId('store-chip-safePay').click();
  await expect(buyer).toHaveURL(/[?&]safe=1/);
  await expect(card).toBeVisible();
  await expect(buyer.getByTestId('store-chip-safePay')).toHaveAttribute('aria-current', 'true');
  await buyer.getByTestId('store-chip-topRated').click();
  await expect(buyer).toHaveURL(/[?&]top=1/);
  await expect(buyer.getByTestId('no-results')).toBeVisible();
  await buyer.getByTestId('store-chip-topRated').click();
  await expect(buyer).not.toHaveURL(/[?&]top=1/);

  // İlan sayfası: satıcı kartı yerine mağaza kutusu; takip et.
  await card.getByTestId('listing-card').click();
  const box = buyer.getByTestId('store-box');
  await expect(box.getByTestId('seller-store')).toHaveText(name);
  await expect(buyer.getByTestId('seller-card')).toHaveCount(0);
  await expect(box.getByTestId('store-followers')).toHaveText('0 takipçi');
  await box.getByTestId('follow-button').click();
  await expect(box.getByTestId('follow-button')).toHaveAttribute('aria-pressed', 'true');
  await expect(box.getByTestId('store-followers')).toHaveText('1 takipçi');
  await expect(box.getByTestId('follow-button')).toBeEnabled();

  // Mağaza sayfası: takip kalıcı, kapak yok; iki ürün, sekmeler ve mağaza içi arama.
  await box.getByTestId('store-visit').click();
  await expect(buyer).toHaveURL(`${WEB.TR}/tr/magaza/${slug}`);
  await expect(buyer.getByTestId('follow-button')).toHaveAttribute('aria-pressed', 'true');
  await expect(buyer.getByTestId('store-followers')).toHaveText('1 takipçi');
  await untilIndexed(buyer, () => buyer.getByTestId('store-listings').getByText(second));
  await expect(buyer.getByTestId('store-listings').getByRole('article')).toHaveCount(2);
  await buyer.getByTestId('store-search').fill('kaban');
  await buyer.getByTestId('store-search-submit').click();
  await expect(buyer.getByTestId('store-listings').getByRole('article')).toHaveCount(1);
  await expect(buyer.getByTestId('store-listings')).toContainText(second);
  // Arama sonucu sayfası indekslenmez.
  await expect(buyer.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await buyer.getByTestId('store-search').fill('olmayanurun');
  await buyer.getByTestId('store-search-submit').click();
  await expect(buyer.getByTestId('store-search-result')).toContainText('olmayanurun');
  await expect(buyer.getByTestId('store-listings')).toHaveCount(0);
  await buyer.getByTestId('store-search-clear').click();
  await expect(buyer.getByTestId('store-listings').getByRole('article')).toHaveCount(2);
  await buyer.getByTestId('store-tab-reviews').click();
  await expect(buyer).toHaveURL(/tab=reviews/);
  await expect(buyer.getByTestId('seller-reviews')).toBeVisible();
  await buyer.getByTestId('store-tab-about').click();
  await expect(buyer.getByRole('heading', { name: t('storefront.about.title') })).toBeVisible();

  // Hesabımda takip listesi; takibi bırakınca sayfa yenilenince liste boş.
  await buyer.goto(`${WEB.TR}/tr/hesabim`);
  await accountNav(buyer, 'tr', 'followedStores').click();
  const followed = buyer.getByTestId('followed-stores');
  await expect(followed).toContainText(name);
  await followed.getByTestId('follow-button').click();
  await expect(followed.getByTestId('follow-button')).toHaveAttribute('aria-pressed', 'false');
  await expect(followed.getByTestId('follow-button')).toBeEnabled();
  await buyer.reload();
  await expect(buyer.getByTestId('no-followed-stores')).toBeVisible();

  // Sahibi kendi mağazasını takip edemez; mağaza dünyası öne çıkanları gösterir.
  await owner.goto(`${WEB.TR}/tr/magaza/${slug}`);
  await expect(owner.getByTestId('store-followers')).toBeVisible();
  await expect(owner.getByTestId('follow-button')).toHaveCount(0);
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(`${WEB.TR}/tr/kesfet/magazalar`);
  await expect(guest.getByTestId('store-chips')).toBeVisible();
  await expect(guest.getByTestId('featured-store').first()).toBeVisible();
  // Oyun ve e-pin kendi dünyasındadır: mağaza kategorilerinde görünmez.
  await expect(guest.getByTestId('store-categories')).toContainText('Kadın');
  await expect(guest.getByTestId('store-categories')).not.toContainText('E-pin');
  await guest.goto(`${WEB.TR}/tr/magaza/${slug}`);
  await expect(guest.getByTestId('follow-login')).toBeVisible();
  // Kolaj görselleri `href`li dış kaynak ön yüklemesi üretmez (ZAP 90003).
  await expect(guest.getByTestId('store-collage').locator('img')).toHaveCount(2);
  const html = await (await guest.request.get(`${WEB.TR}/tr/magaza/${slug}`)).text();
  expect(html).not.toMatch(/<link rel="preload" as="image" href=/);
});
