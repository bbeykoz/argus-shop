import { expect, test, type Browser, type Page } from '@playwright/test';
import {
  ADMIN,
  blockPng,
  enableTwoFactor,
  grantRole,
  messages,
  PASSWORD,
  prepareSeller,
  randomDigits,
  registerAndLogin,
  totp,
  uniqueEmail,
  untilIndexed,
  verifyPhone,
  WEB,
} from './support';

/**
 * Faz 6 kabul kriterleri (ADR-0037–0041, Faz 6g ekranları): e-pin kodu ödemeden sonra 5 sn
 * içinde alıcıda; elle teslimde satıcının notu ve kanıtı; aracılı hesap devrinde destek
 * görevlisinin doğrulaması, üçlü sohbet (gerçek zamanlı) ve alıcının kontrol listesi.
 */

const t = messages('tr');
const ta = messages('tr', 'admin');
const td = (key: string) => t(`digital.${key}`);
const to = (key: string) => t(`orders.${key}`);

async function seller(page: Page): Promise<void> {
  await registerAndLogin(page, WEB.TR, 'tr', {
    email: uniqueEmail('e2e-dijital-satici'),
    password: PASSWORD,
    displayName: 'Kerem',
  });
  const subscriber = `532${randomDigits(7)}`;
  await verifyPhone(page, 'tr', `0${subscriber}`, `+90${subscriber}`);
  await prepareSeller(page, { first: 'Kerem', last: 'Aydın' });
}

async function buyer(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await registerAndLogin(page, WEB.TR, 'tr', {
    email: uniqueEmail('e2e-dijital-alici'),
    password: PASSWORD,
    displayName: 'Deniz',
  });
  const subscriber = `533${randomDigits(7)}`;
  await verifyPhone(page, 'tr', `0${subscriber}`, `+90${subscriber}`);
  return page;
}

/**
 * Dijital ilan yayınlar (E-pin ve Oyun kategorisi; fotoğraf ve konum gerekmez). `fields`:
 * kategoriye özel alanlar (etiket → seçenek adı veya metin). İlan sayfasının adresini döner.
 */
async function publishDigital(
  page: Page,
  input: {
    readonly category: string;
    readonly title: string;
    readonly price: string;
    readonly selects: Readonly<Record<string, string>>;
    readonly texts?: Readonly<Record<string, string>>;
  },
): Promise<string> {
  await page.getByTestId('nav-post-listing').click();
  await page.getByTestId('category-level').getByRole('button', { name: 'E-pin ve Oyun' }).click();
  await page
    .getByTestId('category-level')
    .getByRole('button', { name: input.category, exact: true })
    .click();
  await page.getByLabel(t('wizard.details.titleLabel'), { exact: true }).fill(input.title);
  await page
    .getByLabel(t('wizard.details.descriptionLabel'), { exact: true })
    .fill('Platform üzerinden güvenli ödemeyle hızlı teslim ediyorum.');
  for (const [label, option] of Object.entries(input.selects)) {
    await page.getByLabel(label, { exact: true }).selectOption({ label: option });
  }
  for (const [label, value] of Object.entries(input.texts ?? {})) {
    await page.getByLabel(label, { exact: true }).fill(value);
  }
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=photos/);
  await page.getByTestId('step-next').click();
  await page.getByLabel(t('wizard.price.label'), { exact: true }).fill(input.price);
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=delivery/);
  await page.getByTestId('safe-payment').check();
  await page.getByTestId('step-next').click();
  await page.getByTestId('publish').click();
  await expect(page.getByTestId('published-notice')).toBeVisible();
  await page.getByTestId('my-listings').getByRole('link', { name: input.title }).click();
  await expect(page.getByRole('heading', { level: 1, name: input.title })).toBeVisible();
  return page.url();
}

/** İlanlarım'dan ilanın kod ve stok sayfası. */
async function openStock(page: Page, title: string): Promise<void> {
  await page.goto(`${WEB.TR}/tr/hesabim/ilanlar`);
  await page
    .getByTestId('my-listings')
    .locator('li')
    .filter({ hasText: title })
    .getByTestId('listing-stock-link')
    .click();
  await expect(page.getByRole('heading', { level: 2, name: td('stock.pageTitle') })).toBeVisible();
}

async function pay(page: Page): Promise<void> {
  await page.getByTestId('checkout-submit').click();
  await expect(page.getByTestId('dev-payment')).toBeVisible();
  await page.getByTestId('dev-pay-success').click();
  await expect(page.getByTestId('order-page')).toBeVisible();
}

async function openSale(page: Page, title: string): Promise<void> {
  await page.goto(`${WEB.TR}/tr/hesabim/siparisler`);
  await page.getByTestId('orders-tab-seller').click();
  await page.getByTestId('order-row').filter({ hasText: title }).click();
  await expect(page.getByTestId('order-page')).toBeVisible();
}

async function approve(page: Page): Promise<void> {
  await page.getByTestId('order-approve').click();
  await page.getByTestId('order-approve-confirm').click();
  await expect(page.getByTestId('order-status')).toHaveText(to('status.COMPLETED'));
}

test('TR: e-pin kod yükleme → 2 adet satın alma → kodlar 5 sn içinde alıcıda', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  await seller(page);
  const title = `Valorant 1000 VP ${randomDigits(5)}`;
  const listingUrl = await publishDigital(page, {
    category: 'E-pin',
    title,
    price: '125,00',
    selects: { Teslimat: 'Anında otomatik teslim', 'Oyun / platform': 'Valorant' },
    texts: { 'Paket / tutar': '1000 VP' },
  });

  // Satıcı kodları yapıştırır; tekrar eden satır bir kez eklenir.
  const codes = [1, 2, 3].map((i) => `VP-${randomDigits(8)}-${i}`);
  await openStock(page, title);
  await page.getByTestId('codes-text').fill([...codes, codes[0]].join('\n'));
  await page.getByTestId('codes-submit').click();
  await expect(page.getByTestId('code-stock-AVAILABLE')).toHaveText('3');
  await expect(page.getByTestId('code-list').locator('li')).toHaveCount(3);

  // Alıcı: adres yok; adet seçilir, tutar API'den yeniden alınır.
  const shopper = await buyer(browser);
  await shopper.goto(listingUrl);
  // Oyun ilanı sayfası (giydirme e3): stok, oyuna bağlantı, sekmeler.
  await expect(shopper.getByTestId('game-stock')).toHaveAttribute('data-stock', '3');
  await expect(shopper.getByTestId('game-link')).toHaveAttribute(
    'href',
    /\/tr\/e-pin-ve-oyun\/e-pin\/valorant$/,
  );
  await shopper.getByTestId('tab-safe').click();
  await expect(shopper.getByTestId('safe-trade')).toBeVisible();

  // Soru-Cevap: telefon numarası reddedilir; soru yayınlanır, satıcı ilanda cevaplar.
  const question = `Kod Türkiye bölgesinde çalışır mı ${randomDigits(4)}?`;
  const label = { exact: true };
  await shopper.getByTestId('tab-questions').click();
  await shopper.getByLabel(t('questions.form.label'), label).fill('Beni 0532 123 45 67 arayın');
  await shopper.getByTestId('question-form-submit').click();
  await expect(shopper.getByLabel(t('questions.form.label'), label)).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await expect(shopper.getByTestId('question-item')).toHaveCount(0);
  await shopper.getByLabel(t('questions.form.label'), label).fill(question);
  await shopper.getByTestId('question-form-submit').click();
  await expect(shopper.getByTestId('question-text')).toHaveText(question);
  await expect(shopper.getByTestId('question-author')).toHaveText('D***');
  await page.goto(`${listingUrl}#tab-questions`);
  await expect(page.getByTestId('panel-questions')).toBeVisible();
  // Satıcı kendi ilanına soru soramaz.
  await expect(page.getByTestId('question-form')).toHaveCount(0);
  await page.getByTestId('question-answer-open').click();
  await page.getByLabel(t('questions.reply.label'), label).fill('Evet, bütün bölgelerde çalışır.');
  await page.getByTestId('question-reply-submit').click();
  await expect(page.getByTestId('question-answer')).toContainText('bütün bölgelerde');
  await shopper.goto(listingUrl);
  await expect(shopper.getByTestId('question-answer')).toContainText('bütün bölgelerde');
  await expect(shopper.getByTestId('tab-questions')).toContainText('1');
  await shopper.getByTestId('safe-pay').click();
  await expect(shopper.getByTestId('checkout-digital')).toBeVisible();
  await expect(shopper.getByTestId('checkout-address')).toHaveCount(0);
  const single = await shopper.getByTestId('checkout-total').textContent();
  await shopper.getByTestId('checkout-quantity').fill('2');
  await expect(shopper.getByTestId('checkout-total')).not.toHaveText(single ?? '');
  await expect(shopper.getByTestId('checkout-total')).toContainText('250');

  // Oyunun sayfası (giydirme e2): sayılı tür karosu, "Anında teslim" kartı, oyunun içinde arama.
  const checkoutUrl = shopper.url();
  await shopper.goto(`${WEB.TR}/tr/e-pin-ve-oyun/valorant`);
  await expect(shopper.getByTestId('game-hub')).toBeVisible();
  await untilIndexed(shopper, () => shopper.getByTestId('search-results').getByText(title));
  const card = shopper
    .getByTestId('search-results')
    .locator('[data-game-card="valorant"]')
    .filter({ hasText: title });
  await expect(card.getByTestId('delivery-time')).toContainText(t('games.delivery.instant'));
  await expect(card.getByTestId('game-card-safe')).toHaveText(t('listing.safePayment'));
  await expect(card.getByTestId('game-card-seller')).toContainText('Kerem');
  await expect(async () => {
    await shopper.reload();
    // Karoların sayısı 30 sn önbelleklidir.
    await expect(
      shopper.getByTestId('game-tiles').getByRole('link', { name: 'E-pin' }),
    ).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 45_000 });
  await shopper.getByTestId('game-tiles').getByRole('link', { name: 'E-pin' }).click();
  await expect(shopper).toHaveURL(/\/tr\/e-pin-ve-oyun\/e-pin\/valorant$/);
  await expect(shopper.getByTestId('category-title')).toHaveText('Valorant E-pin');
  await shopper.getByTestId('game-listing-search').getByRole('searchbox').fill(title);
  await shopper.getByTestId('game-listing-search').getByRole('button').click();
  await expect(shopper).toHaveURL(/\/tr\/e-pin-ve-oyun\/e-pin\/valorant\?q=/);
  await expect(shopper.getByTestId('search-results').getByText(title)).toBeVisible();
  await shopper.getByTestId('game-chips').locator('[data-chip="instant"]').click();
  await expect(shopper).toHaveURL(/[?&]q=/);
  await expect(shopper.getByTestId('game-chips').locator('[data-chip="instant"]')).toHaveAttribute(
    'aria-current',
    'true',
  );
  await expect(shopper.getByTestId('search-results').getByText(title)).toBeVisible();
  await shopper.goto(checkoutUrl);
  await shopper.getByTestId('checkout-quantity').fill('2');
  await expect(shopper.getByTestId('checkout-total')).toContainText('250');

  // Ödeme kaydedilir kaydedilmez kodlar teslim edilir (kabul kriteri: 5 sn).
  const paidAt = Date.now();
  await pay(shopper);
  await expect(shopper.getByTestId('order-status')).toHaveText(to('status.DELIVERED'), {
    timeout: 5_000,
  });
  await shopper.getByTestId('reveal-codes').click();
  await expect(shopper.getByTestId('digital-code')).toHaveCount(2);
  expect(Date.now() - paidAt).toBeLessThan(5_000 + 3_000);
  const received = await shopper.getByTestId('digital-code').allTextContents();
  for (const code of received) expect(codes).toContain(code.trim());
  await expect(shopper.getByTestId('order-quantity')).toHaveText('2');
  await approve(shopper);

  // Satıcının deposu: 2 satıldı, 1 satışta.
  await openStock(page, title);
  await expect(page.getByTestId('code-stock-SOLD')).toHaveText('2');
  await expect(page.getByTestId('code-stock-AVAILABLE')).toHaveText('1');
});

test('TR: elle teslim → alıcının teslim bilgisi → satıcının notu ve kanıtı → onay', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  await seller(page);
  const title = `Metin2 yang ${randomDigits(5)}`;
  const listingUrl = await publishDigital(page, {
    category: 'Oyun Parası',
    title,
    price: '80,00',
    selects: { Teslimat: 'Satıcı teslim eder', 'Oyun / platform': 'Metin2' },
    texts: { Sunucu: 'Marmara', Miktar: '100' },
  });
  await openStock(page, title);
  await page.getByTestId('stock-input').fill('5');
  await page.getByTestId('stock-submit').click();
  await expect(page.getByText(td('stock.saved'))).toBeVisible();

  const shopper = await buyer(browser);
  await shopper.goto(listingUrl);
  await shopper.getByTestId('safe-pay').click();
  await shopper.getByTestId('checkout-buyer-note').fill('Karakter: EjderAvcisi, Marmara sunucusu');
  await pay(shopper);
  await expect(shopper.getByTestId('order-status')).toHaveText(to('status.PAID'));
  await expect(shopper.getByTestId('order-deadline')).toBeVisible();

  // Satıcı alıcının bilgisini görür, not ve ekran görüntüsüyle teslim eder.
  await openSale(page, title);
  await expect(page.getByTestId('delivery-buyer-note')).toContainText('EjderAvcisi');
  await page
    .getByTestId('proof-input')
    .setInputFiles({ name: 'teslim.png', mimeType: 'image/png', buffer: blockPng(320, 240) });
  await expect(page.getByTestId('proof-list').locator('li')).toHaveCount(1);
  await page.getByTestId('delivery-note').fill('21:40 takas penceresinde 100 won teslim edildi.');
  await page.getByTestId('deliver-submit').click();
  await expect(page.getByTestId('order-status')).toHaveText(to('status.DELIVERED'));

  await shopper.reload();
  await expect(shopper.getByTestId('delivery-note-view')).toContainText('takas penceresinde');
  await expect(shopper.getByTestId('delivery-proofs').locator('img')).toHaveCount(1);
  await approve(shopper);
});

test('TR: aracılı hesap devri → destek doğrular → sohbet → kontrol listesi → onay', async ({
  page,
  browser,
}) => {
  test.setTimeout(360_000);
  await seller(page);
  const title = `Valorant hesabı ${randomDigits(5)}`;
  const listingUrl = await publishDigital(page, {
    category: 'Oyun Hesabı',
    title,
    price: '900,00',
    selects: {
      Teslimat: 'Hesap devri',
      'Devir şekli': 'Destek görevlisi aracılığıyla',
      'Oyun / platform': 'Valorant',
    },
  });

  const shopper = await buyer(browser);
  await shopper.goto(listingUrl);
  await expect(shopper.getByTestId('game-facts').locator('[data-fact="mediation"]')).toContainText(
    'Destek görevlisi aracılığıyla',
  );
  await shopper.getByTestId('safe-pay').click();
  await expect(shopper.getByTestId('checkout-digital')).toContainText(
    to('checkout.digital.hint.MEDIATED'),
  );
  await expect(shopper.getByTestId('checkout-quantity')).toHaveCount(0);
  await pay(shopper);
  await expect(shopper.getByTestId('mediation-status')).toHaveText(
    to('digital.mediation.waitingSeller.buyer'),
  );

  // Satıcı bilgileri doğrulamaya gönderir; sohbette sistem iletisi, alıcıda canlı.
  await openSale(page, title);
  const login = `oyuncu${randomDigits(6)}`;
  await page.getByTestId('account-login').fill(login);
  await page.getByTestId('account-password').fill('Gizli-Parola-42');
  await page.getByTestId('account-submit').click();
  await expect(page.getByTestId('mediation-status')).toHaveText(
    to('digital.mediation.verifying.seller'),
  );
  await shopper.reload();
  await expect(shopper.getByTestId('order-chat')).toBeVisible();
  await page.getByTestId('chat-input').fill('Merhaba, bilgileri ilettim.');
  await page.getByTestId('chat-send').click();
  await expect(
    shopper.getByTestId('chat-message').filter({ hasText: 'bilgileri ilettim' }),
  ).toBeVisible();

  // Destek görevlisi (2FA'lı personel) üstlenir, bilgileri görür, yazar ve doğrular.
  const supportPage = await (await browser.newContext()).newPage();
  const supportEmail = uniqueEmail('e2e-destek');
  await registerAndLogin(supportPage, WEB.TR, 'tr', {
    email: supportEmail,
    password: PASSWORD,
    displayName: 'Selin',
  });
  const secret = await enableTwoFactor(supportPage, 'tr');
  grantRole(supportEmail, 'SUPPORT', 'TR');
  await supportPage.goto(`${ADMIN}/tr`);
  await supportPage.getByLabel(ta('login.email'), { exact: true }).fill(supportEmail);
  await supportPage.getByLabel(ta('login.password'), { exact: true }).fill(PASSWORD);
  await supportPage.getByRole('button', { name: ta('login.submit') }).click();
  await supportPage
    .getByLabel(ta('login.code'), { exact: true })
    .fill(totp(secret, Date.now() + 30_000));
  await supportPage.getByRole('button', { name: ta('login.verify') }).click();
  await expect(supportPage).toHaveURL(`${ADMIN}/tr/tr`);
  await supportPage
    .getByRole('navigation', { name: ta('nav.label') })
    .getByRole('link', { name: ta('nav.mediation') })
    .click();
  await supportPage
    .getByTestId('mediation-item')
    .filter({ hasText: title })
    .getByRole('link', { name: title })
    .click();
  await expect(supportPage.getByTestId('mediation-order')).toBeVisible();
  await supportPage.getByRole('button', { name: ta('mediation.claim') }).click();
  await expect(supportPage.getByTestId('mediation-owner')).toHaveText(ta('mediation.ownerMe'));
  await supportPage
    .getByTestId('mediation-account')
    .getByRole('button', { name: ta('mediation.account.show') })
    .click();
  await expect(supportPage.getByTestId('account-login')).toHaveText(login);
  await supportPage
    .getByTestId('mediation-message')
    .getByLabel(ta('mediation.chat.label'))
    .fill('Hesabı kontrol ediyorum, birazdan doğrulayacağım.');
  await supportPage
    .getByTestId('mediation-message')
    .getByRole('button', { name: ta('mediation.chat.send') })
    .click();
  // Görevlinin iletisi alıcıya ve satıcıya canlı gelir.
  await expect(
    shopper.getByTestId('chat-message').filter({ hasText: 'kontrol ediyorum' }),
  ).toHaveAttribute('data-side', 'SUPPORT');
  await expect(
    page.getByTestId('chat-message').filter({ hasText: 'kontrol ediyorum' }),
  ).toBeVisible();
  await supportPage.getByRole('button', { name: ta('mediation.verify') }).click();
  await expect(supportPage.getByTestId('mediation-status')).toHaveText(to('status.DELIVERED'));

  // Alıcı bilgileri görür, kontrol listesini tamamlar ve onaylar.
  await shopper.reload();
  await expect(shopper.getByTestId('order-status')).toHaveText(to('status.DELIVERED'));
  await shopper.getByTestId('reveal-account').click();
  await expect(shopper.getByTestId('account-value-login')).toHaveText(login);
  await expect(shopper.getByTestId('order-approve')).toHaveCount(0);
  for (const item of ['password', 'email', 'twoFactor', 'recovery', 'sessions']) {
    await shopper.getByTestId(`checklist-${item}`).check();
  }
  await shopper.getByTestId('checklist-confirm').click();
  await expect(shopper.getByTestId('checklist-done')).toBeVisible();
  await approve(shopper);
  await expect(shopper.getByTestId('recovery-report')).toBeVisible();

  // Satıcı: kazanç bekleme süresinden sonra aktarılır.
  await page.reload();
  await expect(page.getByTestId('payout-status')).toBeVisible();
});
