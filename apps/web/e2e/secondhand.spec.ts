import { expect, test } from '@playwright/test';
import {
  blockPng,
  messages,
  orderBuyer,
  PASSWORD,
  publishFashion,
  randomDigits,
  registerAndLogin,
  uniqueEmail,
  untilIndexed,
  verifyPhone,
  WEB,
} from './support';

test('TR: ikinci el kartı, Hızlı bak, mega menü ve ürün sayfası', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const t = messages('tr');
  const tListing = messages('tr', 'listing');
  await registerAndLogin(page, WEB.TR, 'tr', {
    email: uniqueEmail('e2e-ikinci-el'),
    password: PASSWORD,
    displayName: 'Deniz',
  });
  const subscriber = `538${randomDigits(7)}`;
  await verifyPhone(page, 'tr', `0${subscriber}`, `+90${subscriber}`);
  const digits = randomDigits(6);

  // Satıcının başka bir ürünü (tek fotoğraf): "Satıcının diğer ürünleri" için.
  const other = `Keten gömlek ${digits}`;
  await publishFashion(page, other, ['SHIPPING']);

  // Asıl ilan: marka, durum, beden, iki fotoğraf, kargo satıcıdan (Kargo bedava).
  const title = `Mango trençkot ${digits}`;
  await page.getByTestId('nav-post-listing').click();
  await page.getByLabel(t('wizard.category.search'), { exact: true }).fill('kadin moda');
  await page.getByTestId('category-results').getByRole('button').first().click();
  await page.getByLabel(t('wizard.details.titleLabel'), { exact: true }).fill(title);
  await page
    .getByLabel(t('wizard.details.descriptionLabel'), { exact: true })
    .fill('İki kez giyildi. Astarı temiz, düğmeleri tam. Kuru temizlemeden yeni geldi.');
  await page
    .getByLabel('Kullanım durumu', { exact: true })
    .selectOption({ label: 'Az kullanılmış' });
  await page.getByLabel('Marka (isteğe bağlı)', { exact: true }).fill('Mango');
  await page.getByLabel('Beden', { exact: true }).selectOption({ label: 'M' });
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=photos/);
  await page.getByTestId('photo-input').setInputFiles([
    { name: 'on.png', mimeType: 'image/png', buffer: blockPng() },
    { name: 'arka.png', mimeType: 'image/png', buffer: blockPng() },
  ]);
  const photos = page.getByTestId('photo-item');
  await expect(photos).toHaveCount(2);
  for (const item of await photos.all()) {
    await expect(item).toHaveAttribute('data-status', 'READY', { timeout: 30_000 });
  }
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=price/);
  await page.getByLabel(t('wizard.price.label'), { exact: true }).fill('1.450');
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=location/);
  await page
    .getByLabel(t('wizard.location.levels.TR.1'), { exact: true })
    .selectOption({ label: 'İstanbul' });
  const district = page.getByLabel(t('wizard.location.levels.TR.2'), { exact: true });
  await expect(district.locator('option', { hasText: 'Kadıköy' })).toHaveCount(1);
  await district.selectOption({ label: 'Kadıköy' });
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=delivery/);
  await page.getByLabel(tListing('delivery.SHIPPING'), { exact: true }).check();
  await page.getByLabel(t('wizard.delivery.payer.SELLER'), { exact: true }).check();
  await page.getByTestId('safe-payment').check();
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=preview/);
  await page.getByTestId('publish').click();
  await expect(page.getByTestId('published-notice')).toBeVisible();

  // Alıcı kadın moda listesinde: ürün kartı marka, durum, beden ve çiplerle.
  const buyer = await orderBuyer(browser);
  await buyer.setViewportSize({ width: 1280, height: 900 });
  await buyer.goto(`${WEB.TR}/tr/moda/kadin?q=${encodeURIComponent(title)}`);
  const card = buyer.locator('[data-product-card]').filter({ hasText: title });
  await untilIndexed(buyer, () => card.getByText(title));
  await expect(card.getByTestId('product-card-brand')).toHaveText('Mango');
  const chips = card.getByTestId('product-card-chips');
  await expect(chips).toContainText('M');
  await expect(chips.locator('[data-chip="condition"]')).toHaveText('Az kullanılmış');
  await expect(chips.locator('[data-chip="freeShipping"]')).toHaveText(t('product.freeShipping'));
  await expect(chips.locator('[data-chip="safePayment"]')).toHaveText(t('listing.safePayment'));

  // Fare üstünde ikinci fotoğraf görünür ve "Hızlı bak" belirir.
  const second = card.getByTestId('product-card-second');
  await expect(second).toHaveCSS('opacity', '0');
  await card.hover();
  await expect(second).toHaveCSS('opacity', '1');
  const open = card.getByTestId('quick-look-open');
  await expect(open).toBeVisible();
  await open.click();
  const dialog = buyer.getByTestId('quick-look');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: title })).toBeVisible();
  await expect(dialog.getByTestId('quick-look-counter')).toHaveText('Fotoğraf 1 / 2');
  await expect(dialog.getByTestId('quick-look-details')).toContainText('Astarı temiz');
  await buyer.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();

  // Mega menü: klavyeyle açılır, Esc kapatır ve odak düğmeye döner.
  await buyer.goto(`${WEB.TR}/tr/kesfet/ikinci-el`);
  const mega = buyer.getByTestId('mega-fashion.women');
  await mega.focus();
  await buyer.keyboard.press('Enter');
  await expect(mega).toHaveAttribute('aria-expanded', 'true');
  const panel = buyer.getByTestId('mega-panel').filter({ visible: true });
  await expect(panel.getByRole('link', { name: 'Elbise', exact: true })).toBeVisible();
  await buyer.keyboard.press('Escape');
  await expect(mega).toHaveAttribute('aria-expanded', 'false');
  await expect(mega).toBeFocused();
  // Fareyle üzerine gelince de açılır.
  await mega.hover();
  await expect(mega).toHaveAttribute('aria-expanded', 'true');

  // Ürün sayfası: sayaç, marka, çipler, Alıcı Koruması, satıcının diğer ürünü.
  await buyer.goto(`${WEB.TR}/tr/moda/kadin?q=${encodeURIComponent(title)}`);
  await card.getByTestId('listing-card').click();
  await expect(buyer.getByTestId('product-detail')).toBeVisible();
  await expect(buyer.getByTestId('preview-title')).toHaveText(title);
  await expect(buyer.getByTestId('product-brand')).toHaveText('Mango');
  await expect(buyer.getByTestId('gallery-counter')).toHaveText('1 / 2');
  await expect(buyer.getByTestId('product-chips').locator('[data-chip="size"]')).toHaveText(
    'Beden M',
  );
  // Beden tablosu (ADR-0118): ilanın bedeni vurgulu; yazılan ölçüye uyan beden söylenir.
  await buyer.getByTestId('size-guide-open').click();
  const sizes = buyer.getByTestId('size-guide');
  await expect(sizes.locator('[data-current="true"]')).toContainText(
    t('product.sizeGuide.thisItem'),
  );
  await sizes.getByTestId('size-chest').fill('90');
  await sizes.getByTestId('size-waist').fill('72');
  await expect(sizes.getByTestId('size-suggestion')).toHaveText(
    t('product.sizeGuide.fitsThis').replace('{size}', 'M'),
  );
  await sizes.getByTestId('size-hip').fill('100');
  await expect(sizes.getByTestId('size-suggestion')).toHaveText(
    t('product.sizeGuide.fits').replace('{size}', 'L'),
  );
  // "Bedenim olarak kaydet" (ADR-0150): ürünün M bedeni kayıtlı L'ye uymaz, listede L süzülür.
  await sizes.getByTestId('size-save').click();
  await expect(sizes.getByTestId('size-save')).toHaveText(t('product.sizeGuide.saved'));
  await sizes.getByRole('button', { name: t('product.sizeGuide.close') }).click();
  await expect(sizes).toBeHidden();
  await expect(buyer.getByTestId('product-chips').locator('[data-chip="mySize"]')).toHaveText(
    t('product.mySizeMissing').replace('{size}', 'L'),
  );
  await expect(buyer.getByTestId('buyer-protection')).toContainText(t('product.protection.title'));
  await expect(buyer.getByTestId('safe-pay')).toHaveText(t('product.buy'));
  // Teslimat şekli ve yer de ürün sayfasında yazılı (son inceleme).
  const delivery = buyer.getByTestId('product-delivery');
  await expect(delivery).toContainText(tListing('delivery.SHIPPING'));
  await expect(delivery).toContainText('Kadıköy');
  const others = buyer.getByTestId('seller-others');
  await expect(others.getByText(other)).toBeVisible();
  await expect(others.getByText(title)).toHaveCount(0);

  // Teklif ver: tutar ilan sayfasında girilir; gönderilmeden satıcıya ileti gitmez.
  await buyer.getByTestId('make-offer').click();
  await expect(buyer.getByTestId('make-offer-amount')).toBeVisible();
  await buyer.getByTestId('make-offer-amount').fill('1.300');
  await buyer.getByTestId('make-offer-submit').click();
  await expect(buyer).toHaveURL(/\/mesajlar\/[^/?]+$/);
  await expect(buyer.getByTestId('offer-card').first()).toContainText('1.300');
});

test('ikinci el: fareyle açılan mega menü tıklanınca açık kalır; klavyede odak panele geçer', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${WEB.TR}/tr/kesfet/ikinci-el`);
  const mega = page.getByTestId('mega-fashion.men');
  await mega.hover();
  await expect(mega).toHaveAttribute('aria-expanded', 'true');
  await mega.click();
  await expect(mega).toHaveAttribute('aria-expanded', 'true');
  await page.mouse.move(5, 800);
  await expect(mega).toHaveAttribute('aria-expanded', 'false');

  // Klavye: Enter paneli açar ve odak panelin ilk bağlantısına geçer.
  await mega.focus();
  await page.keyboard.press('Enter');
  await expect(mega).toHaveAttribute('aria-expanded', 'true');
  const panel = page.getByTestId('mega-panel').filter({ visible: true });
  await expect(panel.getByRole('link').first()).toBeFocused();
  // Odak menüden çıkınca panel kapanır.
  await page.getByTestId('world-categories').getByRole('link').first().focus();
  await expect(mega).toHaveAttribute('aria-expanded', 'false');
});

test('ikinci el: azaltılmış harekette kart kalkmaz ve görsel büyümez', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${WEB.TR}/tr/kesfet/ikinci-el`);
  const card = page.locator('[data-product-card]').first();
  await card.hover();
  await expect(card).toHaveCSS('translate', 'none');
  await expect(card.locator('img').first()).toHaveCSS('scale', 'none');
});

test('ikinci el dünyası: dolap şeridi, gruplu panel ve karışık "İlanları Keşfet"', async ({
  page,
}) => {
  const t = messages('tr');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${WEB.TR}/tr/kesfet/ikinci-el`);
  // Şeritte ilk seviye kategoriler; kök adı "İkinci El".
  await expect(page.getByTestId('mega-fashion.men')).toHaveText('Erkek');
  await expect(page.getByTestId('mega-secondHand.electronics')).toBeVisible();
  // Karolar şeritteki kategorilerdir: renkli, sayılı.
  await expect(page.getByTestId('world-categories')).toContainText('Kadın');
  await expect(page.getByTestId('world-categories')).toContainText('Elektronik');
  await expect(page.getByTestId('world-categories')).not.toContainText('Sıfır');
  // Panel: grup başlığı ve alt kategori doğrudan seçilir.
  await page.getByTestId('mega-fashion.men').hover();
  const panel = page.getByTestId('mega-panel').filter({ visible: true });
  await expect(panel.getByRole('link', { name: 'Üst Giyim', exact: true })).toBeVisible();
  await panel.getByRole('link', { name: 'Tişört', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Tişört' })).toBeVisible();
  // Dünya sayfasında kökler ayrı bölüm değil, tek karışık ızgara.
  await page.goto(`${WEB.TR}/tr/kesfet/ikinci-el`);
  await expect(page.getByRole('heading', { name: t('worlds.discover.title') })).toBeVisible();
  // Ürün sayısı veriye bağlı (boş veritabanında az): ızgara dolu ve en çok 20 ürünlü.
  const cards = page.getByTestId('world-discover').locator('[data-product-card]');
  await expect(cards.first()).toBeVisible();
  expect(await cards.count()).toBeLessThanOrEqual(20);
  await expect(page.getByRole('heading', { level: 2, name: 'Moda', exact: true })).toHaveCount(0);
});
