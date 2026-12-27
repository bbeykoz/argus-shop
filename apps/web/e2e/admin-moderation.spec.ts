import { expect, test, type Browser, type Page } from '@playwright/test';
import {
  ADMIN,
  enableTwoFactor,
  grantRole,
  messages,
  publishEpin,
  randomDigits,
  registerAndLogin,
  totp,
  uniqueEmail,
  verifyPhone,
  WEB,
} from './support';

const PASSWORD = 'E2e-Test-Parola-2026';
const ta = messages('tr', 'admin');

/** Sitede kayıt + 2FA, yönetim komutuyla rol, panelde şifre ve TOTP ile giriş. */
async function staffSession(
  page: Page,
  browser: Browser,
  role: string,
  market: 'TR' | 'BG' = 'TR',
): Promise<Page> {
  const email = uniqueEmail('e2e-moderator');
  await registerAndLogin(page, WEB.TR, 'tr', { email, password: PASSWORD, displayName: 'Selin' });
  const secret = await enableTwoFactor(page, 'tr');
  grantRole(email, role, market);

  const admin = await (await browser.newContext()).newPage();
  await admin.goto(`${ADMIN}/tr/login`);
  await admin.getByLabel(ta('login.email'), { exact: true }).fill(email);
  await admin.getByLabel(ta('login.password'), { exact: true }).fill(PASSWORD);
  await admin.getByRole('button', { name: ta('login.submit') }).click();
  // 2FA'yı açarken kullanılan kod tekrar kabul edilmez: sonraki adımın kodu.
  await admin.getByLabel(ta('login.code'), { exact: true }).fill(totp(secret, Date.now() + 30_000));
  await admin.getByRole('button', { name: ta('login.verify') }).click();
  await expect(admin).toHaveURL(`${ADMIN}/tr/${market.toLowerCase()}`);
  return admin;
}

test('TR: kural ilanı incelemeye düşürür; moderatör onaylar ve reddeder, şikâyeti kapatır', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const t = messages('tr');
  const tListing = messages('tr', 'listing');
  const tModeration = messages('tr', 'moderation');
  const id = randomDigits(6);
  // Kurallar katlanmış metinde aranır (rakam harfe döner, 3 → e; tekrar eden harf teke iner):
  // terim yalnızca harf, komşu harfler farklı alfabelerden.
  const suffix = [...id].map((d, i) => (i % 2 ? 'nprstuvwxz' : 'abcdfghjkm')[Number(d)]).join('');
  const term = `yasakkelime${suffix}`;
  const admin = await staffSession(page, browser, 'ADMIN');
  const nav = admin.getByRole('navigation', { name: ta('nav.label') });

  // Kurallar: metin denemesi (kaydedilmez), sonra yeni "İncelemeye al" kuralı.
  await nav.getByRole('link', { name: ta('nav.rules') }).click();
  await expect(admin).toHaveURL(`${ADMIN}/tr/tr/rules`);
  const tester = admin.getByTestId('rule-test');
  await tester.getByLabel(ta('rules.test.text'), { exact: true }).fill(`Satılık ${term} paketi`);
  await tester.getByRole('button', { name: ta('rules.test.submit') }).click();
  await expect(tester.getByTestId('rule-test-result')).toHaveText(ta('rules.test.clean'));

  const ruleForm = admin.getByTestId('rule-new');
  await ruleForm.getByLabel(ta('rules.term'), { exact: true }).fill(term);
  await ruleForm
    .getByLabel(ta('rules.action'), { exact: true })
    .selectOption({ label: ta('rules.actions.REVIEW') });
  await ruleForm.getByRole('button', { name: ta('rules.create') }).click();
  await expect(ruleForm.getByText(ta('rules.created'))).toBeVisible();
  // Liste sayfalı: kural aramayla bulunur.
  const findRule = async () => {
    const filter = admin.getByTestId('rule-filter');
    await filter.getByLabel(ta('rules.search'), { exact: true }).fill(term);
    await filter.getByRole('button', { name: ta('rules.filter') }).click();
    await expect(admin).toHaveURL(new RegExp(`q=${term}`));
  };
  await findRule();
  const ruleRow = admin.getByTestId('rule-row').filter({ hasText: term });
  await expect(ruleRow).toHaveCount(1);

  await tester.getByLabel(ta('rules.test.text'), { exact: true }).fill(`Satılık ${term} paketi`);
  await tester.getByRole('button', { name: ta('rules.test.submit') }).click();
  const result = tester.getByTestId('rule-test-result');
  await expect(result).toContainText(ta('rules.actions.REVIEW'));
  await expect(result).toContainText(term);

  // Satıcı: açıklamada kural kelimesi geçen e-pin ilanı incelemeye gider.
  const sellerContext = await browser.newContext();
  const seller = await sellerContext.newPage();
  await registerAndLogin(seller, WEB.TR, 'tr', {
    email: uniqueEmail('e2e-satici-tr'),
    password: PASSWORD,
    displayName: 'Emre',
  });
  const subscriber = `534${randomDigits(7)}`;
  await verifyPhone(seller, 'tr', `0${subscriber}`, `+90${subscriber}`);
  const postFlagged = async (title: string) => {
    await seller.getByTestId('nav-post-listing').click();
    const levels = seller.getByTestId('category-level');
    await levels.getByRole('button', { name: 'E-pin ve Oyun', exact: true }).click();
    await levels.getByRole('button', { name: 'E-pin', exact: true }).click();
    await seller.getByLabel(t('wizard.details.titleLabel'), { exact: true }).fill(title);
    await seller
      .getByLabel(t('wizard.details.descriptionLabel'), { exact: true })
      .fill(`Anında teslim, ${term} paketi. Ödeme platform üzerinden.`);
    await seller
      .getByLabel('Teslimat', { exact: true })
      .selectOption({ label: 'Anında otomatik teslim' });
    await seller.getByLabel('Oyun / platform', { exact: true }).selectOption({ label: 'Valorant' });
    await seller.getByLabel('Paket / tutar', { exact: true }).fill('1000 VP');
    await seller.getByTestId('step-next').click();
    await expect(seller).toHaveURL(/step=photos/);
    await seller.getByTestId('step-next').click();
    await seller.getByLabel(t('wizard.price.label'), { exact: true }).fill('450');
    await seller.getByTestId('step-next').click();
    await expect(seller).toHaveURL(/step=delivery/);
    await seller.getByTestId('step-next').click();
    await seller.getByTestId('publish').click();
    await expect(seller.getByTestId('published-notice')).toHaveText(
      t('myListings.published.review'),
    );
  };
  const title = `Valorant kod ${id}`;
  const rejectedTitle = `Valorant hesap ${id}`;
  await postFlagged(title);
  await postFlagged(rejectedTitle);
  await sellerContext.close();

  // Moderatör: işaretli kuyrukta ilan; ayrıntıda işaret ve kural alıntısı.
  await nav.getByRole('link', { name: ta('nav.moderation') }).click();
  await admin.getByRole('link', { name: ta('moderation.filters.flagged') }).click();
  await expect(admin).toHaveURL(/flagged=true/);
  const queued = admin.getByTestId('queue-item').filter({ hasText: title });
  await expect(queued).toContainText(tModeration('reasons.OTHER'));
  await queued.getByRole('link', { name: title }).click();
  await expect(admin.getByTestId('listing-title')).toHaveText(title);
  await expect(admin.getByTestId('listing-status')).toHaveText(tListing('status.PENDING_REVIEW'));
  await expect(admin.getByTestId('listing-flags')).toContainText(term);
  await expect(admin.getByTestId('listing-price')).toHaveText('₺450,00');

  // "Diğer" nedeninde not zorunlu; sonra onay.
  const reject = admin.getByTestId('reject-form');
  await reject
    .getByLabel(ta('moderation.decision.code'), { exact: true })
    .selectOption({ label: tListing('rejectReasons.OTHER') });
  await reject.getByRole('button', { name: ta('moderation.decision.reject') }).click();
  await expect(reject.getByRole('alert').first()).toBeVisible();
  await expect(admin.getByTestId('listing-status')).toHaveText(tListing('status.PENDING_REVIEW'));
  await admin.getByTestId('approve').getByRole('button').click();
  await expect(admin.getByTestId('listing-status')).toHaveText(tListing('status.ACTIVE'));
  await expect(admin.getByTestId('approve')).toHaveCount(0);
  const listingUrl = await admin
    .getByRole('link', { name: ta('moderation.detail.publicPage') })
    .getAttribute('href');
  expect(listingUrl?.startsWith(`${WEB.TR}/tr/ilan/`)).toBe(true);

  // Alıcı yayındaki ilanı şikâyet eder.
  const buyerContext = await browser.newContext();
  const buyer = await buyerContext.newPage();
  await registerAndLogin(buyer, WEB.TR, 'tr', {
    email: uniqueEmail('e2e-alici-tr'),
    password: PASSWORD,
    displayName: 'Ayşe',
  });
  await buyer.goto(listingUrl ?? '');
  await buyer.getByTestId('report-open').click();
  const form = buyer.getByTestId('report-form');
  await form.getByLabel(tListing('reports.reasons.FRAUD'), { exact: true }).check();
  await form.getByRole('button', { name: t('report.submit') }).click();
  await expect(buyer.getByText(t('report.sent'))).toBeVisible();
  await buyerContext.close();

  // Şikâyet kuyruğu → ilan ayrıntısı → "ilan uygun" ile şikâyet kapanır, ilan yayında kalır.
  await nav.getByRole('link', { name: ta('nav.reports') }).click();
  const reported = admin.getByTestId('report-item').filter({ hasText: title });
  await expect(reported).toContainText(tListing('reports.reasons.FRAUD'));
  await reported.getByRole('link', { name: title }).click();
  const reports = admin.getByTestId('listing-reports');
  await expect(reports).toContainText(ta('reports.statuses.OPEN'));
  await admin.getByTestId('reports-dismiss').getByRole('button').click();
  await expect(reports).toContainText(ta('reports.statuses.DISMISSED'));
  await expect(admin.getByTestId('reports-dismiss')).toHaveCount(0);
  await expect(admin.getByTestId('listing-status')).toHaveText(tListing('status.ACTIVE'));
  await nav.getByRole('link', { name: ta('nav.reports') }).click();
  await expect(admin.getByTestId('report-item').filter({ hasText: title })).toHaveCount(0);

  // İkinci ilan "yasak ürün" koduyla reddedilir (Faz 8 kabul kriteri: onay ve ret).
  await nav.getByRole('link', { name: ta('nav.moderation') }).click();
  await admin.getByRole('link', { name: ta('moderation.filters.flagged') }).click();
  await admin
    .getByTestId('queue-item')
    .filter({ hasText: rejectedTitle })
    .getByRole('link', { name: rejectedTitle })
    .click();
  await expect(admin.getByTestId('listing-title')).toHaveText(rejectedTitle);
  const rejectForm = admin.getByTestId('reject-form');
  await rejectForm
    .getByLabel(ta('moderation.decision.code'), { exact: true })
    .selectOption({ label: tListing('rejectReasons.PROHIBITED_ITEM') });
  await rejectForm.getByRole('button', { name: ta('moderation.decision.reject') }).click();
  await expect(admin.getByTestId('listing-status')).toHaveText(tListing('status.REJECTED'));
  await expect(admin.getByTestId('reject-form')).toHaveCount(0);

  // Kural silinir (diğer testleri etkilemesin).
  await nav.getByRole('link', { name: ta('nav.rules') }).click();
  await findRule();
  await ruleRow.locator('summary').click();
  await ruleRow.getByRole('button', { name: ta('rules.delete') }).click();
  await expect(ruleRow).toHaveCount(0);
  await admin.context().close();
});

test('TR: moderatör kurallar sayfasına giremez; katalog yöneticisi kuyruğu görmez', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const admin = await staffSession(page, browser, 'MODERATOR');
  const nav = admin.getByRole('navigation', { name: ta('nav.label') });
  await expect(nav.getByRole('link', { name: ta('nav.moderation') })).toBeVisible();
  await expect(nav.getByRole('link', { name: ta('nav.rules') })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: ta('nav.catalog') })).toHaveCount(0);
  await admin.goto(`${ADMIN}/tr/tr/rules`);
  await expect(admin.getByTestId('no-access')).toBeVisible();
  await admin.goto(`${ADMIN}/tr/tr/catalog`);
  await expect(admin.getByTestId('no-access')).toBeVisible();
  await admin.context().close();
});

test('BG: satıcı sohbeti şikâyet eder; moderatör inceler ve alıcıyı kısıtlar (ADR-0029)', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const t = messages('bg');
  const title = `Valorant код ${randomDigits(5)}`;
  const listingUrl = await publishEpin(page, title);

  const buyerContext = await browser.newContext();
  const buyer = await buyerContext.newPage();
  await registerAndLogin(buyer, WEB.BG, 'bg', {
    email: uniqueEmail('e2e-alici-bg'),
    password: PASSWORD,
    displayName: 'Мария',
  });
  const subscriber = `89${randomDigits(7)}`;
  await verifyPhone(buyer, 'bg', `0${subscriber}`, `+359${subscriber}`);
  await buyer.goto(listingUrl);
  await buyer
    .getByTestId('contact-seller')
    .getByRole('button', { name: t('messages.contactSend') })
    .click();
  await expect(buyer.getByTestId('conversation-thread')).toBeVisible();
  const text = `Плати по банков път: BG80 BNBG 9661 1020 3456 78 ${randomDigits(4)}`;
  await buyer.getByTestId('message-input').fill(text);
  await buyer.getByTestId('message-send').click();
  await expect(buyer.getByTestId('message')).toHaveCount(2);
  await buyerContext.close();

  // Satıcı sohbetten şikâyet eder.
  await page.getByTestId('nav-messages').click();
  await page.getByTestId('inbox-item').filter({ hasText: title }).click();
  await page.getByTestId('conversation-report').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(t('messages.reasons.OFF_PLATFORM_PAYMENT'), { exact: true }).check();
  await dialog.getByRole('button', { name: t('messages.reportSend') }).click();
  await expect(dialog.getByText(t('messages.reported'))).toBeVisible();

  // Moderatör (BG): kuyruk → inceleme → kısıtla.
  const staffContext = await browser.newContext();
  const admin = await staffSession(await staffContext.newPage(), browser, 'MODERATOR', 'BG');
  const nav = admin.getByRole('navigation', { name: ta('nav.label') });
  await nav.getByRole('link', { name: ta('nav.messageReports') }).click();
  await expect(admin).toHaveURL(`${ADMIN}/tr/bg/message-reports`);
  const item = admin.getByTestId('message-report-item').filter({ hasText: title });
  await expect(item).toContainText(messages('tr')('messages.reasons.OFF_PLATFORM_PAYMENT'));
  await item.getByRole('link', { name: title }).click();
  await expect(admin.getByTestId('report-messages')).toContainText(text);
  await expect(admin.getByTestId('reported-party')).toContainText('Мария');
  await admin.getByTestId('message-report-restrict').getByRole('button').click();
  await expect(admin.getByTestId('message-report-status')).toContainText(
    ta('messageReports.statuses.ACTIONED'),
  );
  await nav.getByRole('link', { name: ta('nav.messageReports') }).click();
  await expect(admin.getByTestId('message-report-item').filter({ hasText: title })).toHaveCount(0);
  await staffContext.close();
  await admin.context().close();
});
