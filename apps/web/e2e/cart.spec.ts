import { expect, test, type Page } from '@playwright/test';
import {
  messages,
  orderBuyer,
  orderSeller,
  PASSWORD,
  publishFashion,
  randomDigits,
  registerAndLogin,
  storeWithProduct,
  uniqueEmail,
  WEB,
} from './support';

/**
 * Giydirme d2 (ADR-0100): iki mağazadan iki ürün sepete eklenir ve tek ödemeyle alınır; her ürün
 * ayrı sipariştir. Kart reddinden sonra aynı sepet yeniden ödenir ya da vazgeçilir. Mağaza olmayan satıcının
 * ilanında "Sepete Ekle" yoktur.
 * Giydirme d5: ziyaretçinin sepeti çerezdedir, girişte hesabına geçer; klavye odağı kaybolmaz;
 * çıkarılan ürün geri alınır; Bulgaristan'da sepet avroyladır.
 */

const t = messages('tr');

/** Satıcının penceresini kapatır, ürün adresini döner. */
async function closeOwner({ owner, url }: { owner: Page; url: string }): Promise<string> {
  await owner.context().close();
  return url;
}

async function addToCart(page: Page, url: string, count: number): Promise<void> {
  await page.goto(url);
  await page.getByTestId('add-to-cart').click();
  await expect(page.getByTestId('add-to-cart-go')).toBeVisible();
  await expect(page.getByTestId('nav-cart-count')).toHaveText(String(count));
}

/**
 * Sepeti onaylar, adresi doldurup kaydeder (`saved` ise kayıtlı adresle devam eder) ve ödeme
 * kuruluşunun sayfasına geçer.
 */
async function approveAndPay(buyer: Page, total: string, saved = false): Promise<void> {
  await buyer.getByTestId('cart-approve').click();
  await expect(buyer.getByTestId('cart-checkout')).toBeVisible();
  if (saved) {
    // Adres defteri: varsayılan adres seçili gelir, form gösterilmez (ADR-0126).
    await expect(buyer.getByTestId('saved-addresses')).toContainText('Bahariye Cad. No: 5');
    await expect(buyer.getByTestId('address-region')).toHaveCount(0);
  } else {
    await fillAddress(buyer);
  }
  await expect(buyer.getByTestId('cart-pay')).toContainText(total);
  await buyer.getByTestId('cart-pay').click();
  await expect(buyer.getByTestId('dev-payment-amount')).toHaveText(total);
}

async function fillAddress(buyer: Page): Promise<void> {
  await buyer.getByLabel(t('orders.checkout.fullName'), { exact: true }).fill('Mehmet Demir');
  await buyer.getByLabel(t('orders.checkout.phone'), { exact: true }).fill('0533 123 45 67');
  await buyer.getByTestId('address-region').selectOption({ label: 'İstanbul' });
  await expect(
    buyer.getByTestId('address-place').locator('option', { hasText: 'Kadıköy' }),
  ).toHaveCount(1);
  await buyer.getByTestId('address-place').selectOption({ label: 'Kadıköy' });
  await buyer.getByLabel(t('orders.checkout.line'), { exact: true }).fill('Bahariye Cad. No: 5');
  await buyer.getByTestId('address-remember').check();
}

test('TR: iki mağaza, tek ödeme, iki sipariş; red, vazgeçme ve yeniden ödeme', async ({
  browser,
}) => {
  test.setTimeout(420_000);
  const suffix = randomDigits(6);
  const names = [`Lale Butik ${suffix}`, `Can Spor ${suffix}`] as const;
  const titles = [`Saten elbise ${suffix}`, `Koşu montu ${suffix}`] as const;
  const [first, second, buyer] = await Promise.all([
    storeWithProduct(browser, names[0], titles[0]).then(closeOwner),
    storeWithProduct(browser, names[1], titles[1]).then(closeOwner),
    orderBuyer(browser),
  ]);

  // Telefonu doğrulanmamış üye adres formunu boşuna doldurmaz: doğrulamaya yönlendirilir.
  const newcomer = await (await browser.newContext()).newPage();
  await registerAndLogin(newcomer, WEB.TR, 'tr', {
    email: uniqueEmail('e2e-yeni-tr'),
    password: PASSWORD,
    displayName: 'Deniz',
  });
  await addToCart(newcomer, first!, 1);
  await newcomer.goto(`${WEB.TR}/tr/sepet/odeme`);
  await expect(newcomer.getByTestId('cart-verify-phone')).toBeVisible();
  await expect(newcomer.getByTestId('cart-pay')).toHaveCount(0);
  await newcomer.context().close();

  // Boş sepet mağazalara yönlendirir.
  await buyer.getByTestId('nav-cart').click();
  await expect(buyer.getByTestId('cart-empty')).toBeVisible();

  await addToCart(buyer, first!, 1);
  await addToCart(buyer, second!, 2);
  await buyer.getByTestId('add-to-cart-go').click();
  await expect(buyer).toHaveURL(`${WEB.TR}/tr/sepet`);
  await expect(buyer.getByTestId('cart-store')).toHaveCount(2);
  for (const [i, name] of names.entries()) {
    const group = buyer.getByTestId('cart-store').filter({ hasText: name });
    await expect(group.getByTestId('cart-line')).toContainText(titles[i]!);
  }

  // Çıkar ve geri ekle: sayaç sayfa yenilenmeden değişir.
  await buyer
    .getByTestId('cart-line')
    .filter({ hasText: titles[1] })
    .getByTestId('cart-remove')
    .click();
  await expect(buyer.getByTestId('cart-line')).toHaveCount(1);
  await expect(buyer.getByTestId('nav-cart-count')).toHaveText('1');
  await addToCart(buyer, second!, 2);
  await buyer.getByTestId('nav-cart').click();

  const total = (await buyer.getByTestId('cart-total').textContent())?.trim() ?? '';
  // Telefonda onay düğmesi alttaki çubuktadır; canlı destek sayfada durmaz, menüden açılır.
  await buyer.setViewportSize({ width: 390, height: 844 });
  await expect(buyer.getByTestId('live-chat-button')).toBeHidden();
  await buyer.getByTestId('menu-open').click();
  await buyer.getByTestId('menu-live-chat').click();
  await expect(buyer.getByTestId('live-chat-panel')).toBeVisible();
  await buyer.keyboard.press('Escape');
  await expect(buyer.getByTestId('live-chat-panel')).toHaveCount(0);
  await buyer.getByTestId('cart-approve-mobile').click({ trial: true, timeout: 5_000 });
  await buyer.setViewportSize({ width: 1280, height: 720 });
  await approveAndPay(buyer, total);

  // Kart reddi: siparişler bekler, ürünler sepette "ödeme bekliyor" altında.
  await buyer.getByTestId('dev-pay-failure').click();
  await expect(buyer.getByTestId('group-status')).toHaveAttribute('data-status', 'PENDING');
  await expect(buyer.getByTestId('group-declined')).toBeVisible();
  await buyer.getByTestId('nav-cart').click();
  await expect(buyer.getByTestId('cart-pending')).toBeVisible();
  await expect(buyer.getByTestId('cart-line')).toHaveCount(0);

  // Vazgeç: ürünler beklemeden sepete döner; sepet yeniden onaylanabilir.
  await buyer.getByTestId('cart-pending-cancel').click();
  await expect(buyer.getByTestId('cart-line')).toHaveCount(2);
  await expect(buyer.getByTestId('cart-pending')).toHaveCount(0);
  await approveAndPay(buyer, total, true);
  await buyer.getByTestId('dev-pay-failure').click();
  await expect(buyer.getByTestId('group-cancel')).toBeVisible();
  await buyer.getByTestId('nav-cart').click();

  // Yeniden dene: tek ödeme iki siparişi de öder.
  await buyer.getByTestId('cart-pending-pay').click();
  await buyer.getByTestId('group-pay').click();
  await buyer.getByTestId('dev-pay-success').click();
  await expect(buyer.getByTestId('group-status')).toHaveAttribute('data-status', 'PAID');
  await expect(buyer.getByTestId('group-order')).toHaveCount(2);
  for (const title of titles) {
    await expect(buyer.getByTestId('group-order').filter({ hasText: title })).toContainText(
      t('orders.status.PAID'),
    );
  }
  await expect(buyer.getByTestId('nav-cart-count')).toBeHidden();
  await buyer.getByTestId('group-order').first().click();
  await expect(buyer.getByTestId('order-status')).toHaveText(t('orders.status.PAID'));
});

test('TR: mağaza olmayan satıcının ilanında sepete ekle yok', async ({ browser }) => {
  test.setTimeout(240_000);
  const seller = await (await browser.newContext()).newPage();
  await orderSeller(seller);
  const url = await publishFashion(seller, `Keten gömlek ${randomDigits(6)}`, ['SHIPPING']);
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(url);
  await expect(visitor.getByTestId('safe-pay')).toBeVisible();
  await expect(visitor.getByTestId('add-to-cart')).toHaveCount(0);
  await visitor.getByTestId('nav-cart').click();
  await expect(visitor).toHaveURL(`${WEB.TR}/tr/sepet`);
  await expect(visitor.getByTestId('cart-empty')).toBeVisible();
});

test('TR: ziyaretçi sepeti; klavye odağı, geri alma ve girişte hesaba geçiş', async ({
  browser,
}) => {
  test.setTimeout(420_000);
  const suffix = randomDigits(6);
  const titles = [`İpek şal ${suffix}`, `Yün kazak ${suffix}`] as const;
  const account = {
    email: uniqueEmail('e2e-ziyaretci-tr'),
    password: PASSWORD,
    displayName: 'Deniz',
  };
  const member = await (await browser.newContext()).newPage();
  const [{ owner, url: first }] = await Promise.all([
    storeWithProduct(browser, `Selin Moda ${suffix}`, titles[0]),
    registerAndLogin(member, WEB.TR, 'tr', account),
  ]);
  await member.context().close();
  await owner.goto(`${WEB.TR}/tr`);
  const second = await publishFashion(owner, titles[1], ['SHIPPING']);
  await owner.context().close();

  const visitor = await (await browser.newContext()).newPage();
  const guestCookie = async () =>
    (await visitor.context().cookies()).find((cookie) => cookie.name.endsWith('argus_cart'));

  // Klavyeyle ekleme: düğme bağlantıya dönüşür, odak onda kalır.
  await visitor.goto(first);
  // Giriş bağlantılarının adresinde dil bir kez geçer (teklif, mesaj, favori, takip, şikâyet).
  await expect(visitor.locator('a[href^="/tr/giris?next="]').first()).toBeVisible();
  await expect(visitor.locator('a[href^="/tr/tr/"]')).toHaveCount(0);
  // `press` düğmenin etkinleşmesini beklemez: sayfa hazır olmadan basılan tuş boşa gider.
  await expect(visitor.getByTestId('add-to-cart')).toBeEnabled();
  await visitor.getByTestId('add-to-cart').press('Enter');
  await expect(visitor.getByTestId('add-to-cart-go')).toBeFocused();
  await expect(visitor.getByTestId('nav-cart-count')).toHaveText('1');
  expect((await guestCookie())?.httpOnly).toBe(true);
  await addToCart(visitor, second, 2);

  await visitor.getByTestId('add-to-cart-go').click();
  await expect(visitor.getByTestId('cart-line')).toHaveCount(2);
  await expect(visitor.getByTestId('cart-guest')).toBeVisible();
  const total = (await visitor.getByTestId('cart-total').textContent())?.trim() ?? '';

  // Klavyeyle çıkarma: odak sıradaki "Çıkar"a, son üründen sonra başlığa gider.
  await visitor.getByTestId('cart-remove').first().press('Enter');
  await expect(visitor.getByTestId('cart-line')).toHaveCount(1);
  await expect(visitor.getByTestId('cart-remove')).toBeFocused();
  await visitor.getByTestId('cart-remove').press('Enter');
  await expect(visitor.getByTestId('cart-empty')).toBeVisible();
  await expect(visitor.locator('#cart-title')).toBeFocused();
  await expect(visitor.getByTestId('nav-cart-count')).toBeHidden();
  expect(await guestCookie()).toBeUndefined();

  // Geri al: ürün aynı adetle döner, bildirim kapanır.
  await visitor.getByTestId('cart-undo-button').click();
  await expect(visitor.getByTestId('cart-line')).toHaveCount(1);
  await expect(visitor.getByTestId('cart-undo')).toHaveCount(0);
  await expect(visitor.getByTestId('nav-cart-count')).toHaveText('1');
  // Sepette kalan ürün en son çıkarılandır; diğeri yeniden eklenir.
  const back = (await visitor.getByTestId('cart-line').textContent()) ?? '';
  await addToCart(visitor, back.includes(titles[0]) ? second : first, 2);
  await visitor.goto(`${WEB.TR}/tr/sepet`);
  await expect(visitor.getByTestId('cart-total')).toHaveText(total);

  // Satıştan kalkan ürün söylenir ve çerezden silinir: sayaçta kalmaz, bir daha söylenmez.
  const cookie = (await guestCookie())!;
  await visitor
    .context()
    .addCookies([{ ...cookie, value: `${cookie.value}~${crypto.randomUUID()}.1` }]);
  await visitor.reload();
  await expect(visitor.getByTestId('cart-dropped')).toBeVisible();
  await expect(visitor.getByTestId('nav-cart-count')).toHaveText('2');
  await expect.poll(async () => (await guestCookie())?.value).toBe(cookie.value);
  await visitor.reload();
  await expect(visitor.getByTestId('cart-line')).toHaveCount(2);
  await expect(visitor.getByTestId('cart-dropped')).toHaveCount(0);

  // Ödeme giriş ister; dönüşte ürünler hesabın sepetindedir ve çerez silinmiştir.
  await expect(visitor.getByTestId('cart-approve')).toHaveText(t('cart.approveGuest'));
  await visitor.getByTestId('cart-approve').click();
  await expect(visitor).toHaveURL(/\/tr\/giris\?next=/);
  await visitor.getByLabel(t('auth.login.email'), { exact: true }).fill(account.email);
  await visitor.getByLabel(t('auth.login.password'), { exact: true }).fill(account.password);
  await visitor.getByRole('button', { name: t('auth.login.submit') }).click();
  await expect(visitor).toHaveURL(`${WEB.TR}/tr/sepet/odeme`);
  await expect(visitor.getByTestId('cart-welcome')).toContainText(t('cart.welcome.title'));
  await expect(visitor.getByTestId('cart-welcome').locator('img')).toHaveCount(2);
  await expect(visitor.getByTestId('nav-cart-count')).toHaveText('2');
  expect(await guestCookie()).toBeUndefined();

  // Bant bir kez görünür; sepet artık hesaptadır.
  await visitor.goto(`${WEB.TR}/tr/sepet`);
  await expect(visitor.getByTestId('cart-line')).toHaveCount(2);
  await expect(visitor.getByTestId('cart-guest')).toHaveCount(0);
  await expect(visitor.getByTestId('cart-welcome')).toHaveCount(0);
  await expect(visitor.getByTestId('cart-total')).toHaveText(total);
});

test('BG: iki mağazadan avroyla sepet, tek ödeme, iki sipariş', async ({ browser }) => {
  test.setTimeout(420_000);
  const tb = messages('bg');
  const suffix = randomDigits(6);
  const titles = [`Копринена рокля ${suffix}`, `Вълнено палто ${suffix}`] as const;
  const [first, second, buyer] = await Promise.all([
    storeWithProduct(browser, `Роза Мода ${suffix}`, titles[0], 'BG').then(closeOwner),
    storeWithProduct(browser, `Витоша Стил ${suffix}`, titles[1], 'BG').then(closeOwner),
    orderBuyer(browser, 'BG'),
  ]);
  await addToCart(buyer, first!, 1);
  await addToCart(buyer, second!, 2);
  await buyer.getByTestId('add-to-cart-go').click();
  await expect(buyer.getByTestId('cart-store')).toHaveCount(2);
  const total = (await buyer.getByTestId('cart-total').textContent())?.trim() ?? '';
  // İki ürün 1250,50 € ve kargoları: ondalık virgül, sonda €. Bulgarcada dört basamaklı tutar
  // gruplanmaz (ADR-0002).
  expect(total).toMatch(/^25\d\d,\d\d\s€$/);

  await buyer.getByTestId('cart-approve').click();
  await buyer.getByTestId('address-kind-POINT').check();
  await buyer.getByLabel(tb('orders.checkout.fullName'), { exact: true }).fill('Иван Петров');
  await buyer.getByLabel(tb('orders.checkout.phone'), { exact: true }).fill('0888 123 456');
  await buyer
    .getByLabel(tb('orders.checkout.carrier'), { exact: true })
    .selectOption({ label: tb('orders.carriers.econt') });
  await buyer.getByLabel(tb('orders.checkout.pointCode'), { exact: true }).fill('SOF-1234');
  await buyer.getByTestId('cart-pay').click();
  await expect(buyer.getByTestId('dev-payment-amount')).toHaveText(total);
  await buyer.getByTestId('dev-pay-success').click();
  await expect(buyer.getByTestId('group-status')).toHaveAttribute('data-status', 'PAID');
  await expect(buyer.getByTestId('group-order')).toHaveCount(2);
  for (const title of titles) {
    await expect(buyer.getByTestId('group-order').filter({ hasText: title })).toContainText(
      tb('orders.status.PAID'),
    );
  }
});

test('TR: adres defteri: ekle, düzenle, varsayılan yap, sil', async ({ browser }) => {
  test.setTimeout(180_000);
  const buyer = await orderBuyer(browser);
  const save = () => buyer.getByTestId('address-save').click();
  const item = (text: string) => buyer.getByTestId('address-item').filter({ hasText: text });
  await buyer.goto(`${WEB.TR}/tr/hesabim/adreslerim`);
  await expect(buyer.getByTestId('no-addresses')).toBeVisible();
  for (const [label, line] of [
    ['Ev', 'Bahariye Cad. No: 5'],
    ['İş', 'Moda Cad. No: 12'],
  ] as const) {
    await buyer.getByTestId('address-add').click();
    await buyer.getByLabel(t('addresses.label'), { exact: true }).fill(label);
    await buyer.getByLabel(t('orders.checkout.fullName'), { exact: true }).fill('Mehmet Demir');
    await buyer.getByLabel(t('orders.checkout.phone'), { exact: true }).fill('0533 123 45 67');
    await buyer.getByTestId('address-region').selectOption({ label: 'İstanbul' });
    await buyer.getByTestId('address-place').selectOption({ label: 'Kadıköy' });
    await buyer.getByLabel(t('orders.checkout.line'), { exact: true }).fill(line);
    await save();
    await expect(item(line)).toContainText('Kadıköy, İstanbul');
  }
  await expect(item('Bahariye')).toContainText(t('addresses.default'));

  await item('Moda').getByTestId('address-default').click();
  await expect(item('Moda')).toContainText(t('addresses.default'));

  // Kayıtlı il ve ilçe seçili gelir.
  await item('Bahariye').getByTestId('address-edit').click();
  await expect(buyer.getByTestId('address-place').locator('option:checked')).toHaveText('Kadıköy');
  await buyer.getByLabel(t('orders.checkout.line'), { exact: true }).fill('Bahariye Cad. No: 7');
  await save();
  await expect(item('Bahariye Cad. No: 7')).toBeVisible();

  buyer.on('dialog', (dialog) => void dialog.accept());
  await item('Moda').getByTestId('address-delete').click();
  await expect(buyer.getByTestId('address-item')).toHaveCount(1);
  await expect(item('Bahariye')).toContainText(t('addresses.default'));
  await buyer.context().close();
});
