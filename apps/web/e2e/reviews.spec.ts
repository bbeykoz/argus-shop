import { expect, test, type Page } from '@playwright/test';
import {
  ADMIN,
  adminSession,
  blockPng,
  messages,
  orderBuyer,
  orderSeller,
  payOnProviderPage,
  publishFashion,
  randomDigits,
  WEB,
} from './support';

/**
 * Faz 8i (ADR-0061): alıcı elden teslimle tamamlanan siparişte satıcıyı puanlar, iletişim
 * bilgisi reddedilir, düzenler; satıcı yanıtlar; yorum profilde dağılım ve süzgeçle görünür;
 * başka kullanıcı şikâyet eder, moderatör gizler, yorum listeden kalkar.
 */

const t = messages('tr');
const tr = (key: string) => t(`reviews.${key}`);
const ta = messages('tr', 'admin');

async function openSale(page: Page, title: string) {
  await page.goto(`${WEB.TR}/tr/hesabim/siparisler`);
  await page.getByTestId('orders-tab-seller').click();
  await page.getByTestId('order-row').filter({ hasText: title }).click();
  await expect(page.getByTestId('order-page')).toBeVisible();
}

test('TR: tamamlanan siparişte değerlendirme → yanıt → profil → şikâyet → moderatör gizler', async ({
  page,
  browser,
}) => {
  test.setTimeout(360_000);
  await orderSeller(page);
  const title = `Yeşil mont ${randomDigits(5)}`;
  // Koşu başına benzersiz yorum: yarıda kalan koşunun kuyruktaki kaydı karışmaz.
  const comment = `Ürün anlatıldığı gibiydi, teslim hızlıydı ${randomDigits(5)}.`;
  const listingUrl = await publishFashion(page, title, ['PICKUP']);

  // Alıcı öder; satıcının koduyla teslim alınca sipariş tamamlanır.
  const buyer = await orderBuyer(browser);
  await buyer.goto(listingUrl);
  await buyer.getByTestId('safe-pay').click();
  await buyer.getByTestId('checkout-submit').click();
  await payOnProviderPage(buyer, /1\.250,50/);
  const orderUrl = buyer.url();
  await openSale(page, title);
  const pin = (await page.getByTestId('handover-pin').textContent())?.trim() ?? '';
  await buyer.reload();
  await buyer.getByTestId('handover-input').fill(pin);
  await buyer.getByTestId('handover-submit').click();
  await expect(buyer.getByTestId('order-status')).toHaveText(t('orders.status.COMPLETED'));

  // Değerlendirme kartı: yıldızsız gönderim ve iletişim bilgisi reddedilir.
  const card = buyer.getByTestId('order-review');
  await expect(card.getByRole('heading')).toHaveText(tr('order.title.buyer'));
  await card.getByTestId('review-submit').click();
  await expect(card.getByText(tr('form.ratingRequired'))).toBeVisible();
  await card.getByTestId('review-star-4').check({ force: true });
  await card.getByLabel(tr('form.comment')).fill('Beni 0532 123 45 67 numarasından arayın');
  await card.getByTestId('review-submit').click();
  // Alan hatası API'den gelir (ilk denemenin yıldız uyarısıyla karışmasın).
  await expect(card.getByLabel(tr('form.comment'))).toHaveAttribute('aria-invalid', 'true');
  await expect(card.getByTestId('order-review-current')).toHaveCount(0);

  await card.getByTestId('review-star-4').check({ force: true });
  await card.getByLabel(tr('form.comment')).fill(comment);
  // Fotoğraf seçilince yüklenir ve önizlemesi görünür (ADR-0137).
  await card
    .getByTestId('review-photo-input')
    .setInputFiles({ name: 'mont.png', mimeType: 'image/png', buffer: blockPng(320, 240) });
  await expect(card.getByTestId('review-photo-preview')).toHaveCount(1);
  await expect(card.getByTestId('review-submit')).toBeEnabled();
  await card.getByTestId('review-submit').click();
  await expect(card.getByTestId('order-review-stars')).toHaveAttribute('data-rating', '4');

  await expect(card.getByTestId('order-review-photos').getByRole('button')).toHaveCount(1);

  // Düzenleme: 5 yıldız; fotoğraf kalır.
  await card.getByTestId('order-review-edit').locator('summary').click();
  const edit = card.getByTestId('order-review-edit').getByTestId('review-form');
  await edit.getByTestId('review-star-5').check({ force: true });
  await edit.getByTestId('review-submit').click();
  await expect(card.getByTestId('order-review-stars')).toHaveAttribute('data-rating', '5');
  await expect(card.getByTestId('order-review-photos').getByRole('button')).toHaveCount(1);

  // Satıcı yorumu görür ve bir kez yanıtlar.
  await page.reload();
  const sellerCard = page.getByTestId('order-review');
  await expect(sellerCard.getByRole('heading')).toHaveText(tr('order.title.seller'));
  await expect(sellerCard.getByTestId('order-review-stars')).toHaveAttribute('data-rating', '5');
  await sellerCard.getByLabel(tr('reply.label')).fill('Teşekkür ederiz, yine bekleriz.');
  await sellerCard.getByTestId('review-reply-submit').click();
  await expect(sellerCard.getByTestId('order-review-reply')).toContainText('Teşekkür ederiz');
  await expect(sellerCard.getByTestId('review-reply-form')).toHaveCount(0);

  // Alıcı yanıtı görür; artık düzenleyemez.
  await buyer.goto(orderUrl);
  await expect(buyer.getByTestId('order-review-reply')).toContainText('Teşekkür ederiz');
  await expect(buyer.getByTestId('order-review-edit')).toHaveCount(0);
  await buyer.context().close();

  // Profil: yorum, maskeli ad, yanıt, dağılım ve süzgeç (ortalama 3 yorumdan sonra).
  await page.goto(listingUrl);
  await page.getByTestId('seller-card').getByRole('link').first().click();
  const reviews = page.getByTestId('seller-reviews');
  await expect(reviews.getByRole('heading', { level: 2 })).toHaveText(
    tr('title').replace('{count}', '1'),
  );
  await expect(reviews.getByTestId('reviews-summary')).toContainText(
    tr('notEnough').replace('{min}', '3'),
  );
  const item = reviews.getByTestId('review-item');
  await expect(item).toHaveCount(1);
  await expect(item).toContainText('M***');
  await expect(item.getByTestId('review-comment')).toHaveText(comment);
  await expect(item.getByTestId('review-reply')).toContainText('Teşekkür ederiz');
  await expect(reviews.getByTestId('reviews-bar-5')).toContainText('1');
  // Alıcının fotoğrafı büyür; "Fotoğraflı" süzgeci yorumu gösterir.
  await item.getByTestId('review-photos').getByRole('button').click();
  const viewer = item.getByTestId('review-photo-viewer');
  await expect(viewer.getByRole('img')).toBeVisible();
  await viewer.getByTestId('review-photo-close').click();
  await expect(viewer).toBeHidden();
  await reviews.getByTestId('reviews-filter-photos').click();
  await expect(page).toHaveURL(/photos=1/);
  await expect(item).toHaveCount(1);
  // Kendi profilinde şikâyet düğmesi yok.
  await expect(item.getByTestId('review-report')).toHaveCount(0);
  await reviews.getByTestId('reviews-filter-1').click();
  await expect(page.getByTestId('reviews-empty')).toHaveText(tr('emptyFiltered'));
  const profileUrl = page.url().replace(/\?.*$/, '');

  // Başka kullanıcı şikâyet eder.
  const reader = await orderBuyer(browser);
  await reader.goto(profileUrl);
  const report = reader.getByTestId('review-item').getByTestId('review-report');
  await report.locator('summary').click();
  await report.getByLabel(t('reviews.report.reason')).selectOption('OFFENSIVE');
  await report.getByTestId('review-report-submit').click();
  await expect(reader.getByText(tr('report.sent'))).toBeVisible();
  await reader.context().close();

  // Moderatör kuyrukta görür ve gizler; yorum profilden kalkar.
  const admin = await adminSession(browser, 'MODERATOR');
  await admin.goto(`${ADMIN}/tr/tr/reviews`);
  const queued = admin.getByTestId('review-queue-item').filter({ hasText: comment });
  await expect(queued.getByTestId('review-queue-reports')).toContainText(
    messages('tr', 'review')('reportReasons.OFFENSIVE'),
  );
  await expect(queued.getByTestId('review-decide-REMOVE_REPLY')).toBeVisible();
  await expect(queued.getByTestId('review-queue-photos').getByRole('img')).toHaveCount(1);
  const hide = queued.getByTestId('review-decide-HIDE');
  // Gerekçesiz gizleme reddedilir; gerekçe yazara gider (ADR-0065).
  await hide.getByRole('button').click();
  await expect(hide.getByLabel(ta('reviews.hideNote'))).toHaveAttribute('aria-invalid', 'true');
  await hide.getByLabel(ta('reviews.hideNote')).fill('Satıcıya yönelik hakaret içeriyor.');
  await hide.getByRole('button').click();
  // Karar verilen yorum kuyruktan çıkar (sayfa yeniden çizilir).
  await expect(queued).toHaveCount(0);
  await admin.reload();
  await expect(admin.getByRole('heading', { level: 1 })).toHaveText(ta('reviews.title'));
  await expect(admin.getByTestId('review-queue-item').filter({ hasText: comment })).toHaveCount(0);
  await admin.context().close();

  await page.goto(profileUrl);
  await expect(page.getByTestId('reviews-empty')).toHaveText(tr('empty'));
});
