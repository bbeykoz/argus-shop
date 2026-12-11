import { expect, test } from '@playwright/test';
import {
  ADMIN,
  adminSession,
  extract,
  messages,
  messageWithSubject,
  orderBuyer,
  orderSeller,
  publishFashion,
  randomDigits,
  uniqueEmail,
  WEB,
} from './support';

/**
 * Faz 7h (ADR-0048/0051): yaptırım altındaki hesabın deneyimi, itiraz ve girişsiz DSA bildirimi.
 */

const t = messages('tr');
const ta = messages('tr', 'admin');
const tp = messages('tr', 'penalties');
const te = messages('tr', 'email');

test('TR: moderatör kısıtlar → bant ve kapalı düğmeler → kullanıcı itiraz eder → başka görevli kaldırır', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const user = await orderBuyer(browser);
  await user.goto(`${WEB.TR}/tr/hesabim`);
  const profile = await user
    .getByRole('link', { name: t('profile.viewPublic') })
    .getAttribute('href');
  const userId = (profile ?? '').split('/').pop()?.replace(/^tr_/, '') ?? '';
  expect(userId).toMatch(/^[0-9a-f-]{36}$/);
  // Yaptırım yokken menüde sayfa var ve boş.
  await user.goto(`${WEB.TR}/tr/hesabim/yaptirimlar`);
  await expect(user.getByTestId('penalties-empty')).toBeVisible();
  await expect(user.getByTestId('standing-banner')).toHaveCount(0);

  // Moderatör gerekçeli kısıtlama verir.
  const statement = `Mesajlarda IBAN paylaşarak platform dışı ödeme istendi (${randomDigits(4)}).`;
  const moderator = await adminSession(browser, 'MODERATOR');
  await moderator.goto(`${ADMIN}/tr/tr/users/${userId}/penalties`);
  const form = moderator.getByTestId('penalty-form');
  await form.getByLabel(ta('penalties.form.level'), { exact: true }).selectOption('RESTRICTION');
  await form.getByLabel(ta('penalties.form.statement'), { exact: true }).fill(statement);
  await form.getByRole('button', { name: ta('penalties.form.submit') }).click();
  await expect(moderator.getByTestId('penalty-history')).toContainText(statement);

  // Kullanıcı: her sayfada bant; "İlan ver" kapalı, sihirbaz açılmaz.
  await user.goto(`${WEB.TR}/tr`);
  await expect(user.getByTestId('standing-banner')).toContainText(t('standing.details'));
  await expect(user.getByTestId('nav-post-listing')).toBeDisabled();
  await user.goto(`${WEB.TR}/tr/ilan-ver`);
  await expect(user.getByTestId('post-listing-closed')).toContainText(
    t('standing.note.restricted'),
  );

  // Yaptırımlar sayfası: gerekçe, etki ve itiraz.
  await user.getByTestId('standing-banner').getByRole('link').click();
  await expect(user).toHaveURL(/\/tr\/hesabim\/yaptirimlar$/);
  const item = user.getByTestId('penalty');
  await expect(item.getByTestId('penalty-statement')).toHaveText(statement);
  await expect(item).toContainText(tp('effects.RESTRICTION'));
  await item.getByTestId('penalty-appeal-open').click();
  await item
    .getByTestId('penalty-appeal-statement')
    .fill('Paylaştığım numara kargo takip numarasıydı, IBAN değildi.');
  await item.getByTestId('penalty-appeal-submit').click();
  await expect(item.getByTestId('penalty-appeal-status')).toHaveText(tp('appealStatus.PENDING'));

  // Kararı veren görevli itirazı inceleyemez; başka bir moderatör yaptırımı kaldırır.
  const reviewer = await adminSession(browser, 'MODERATOR');
  await reviewer.goto(`${ADMIN}/tr/tr/users/${userId}/penalties`);
  await reviewer.getByTestId('penalty-appeal-link').click();
  const decision = reviewer.getByTestId('appeal-decision');
  await decision.getByLabel(ta('appeals.form.outcome'), { exact: true }).selectOption('REVOKED');
  await decision
    .getByLabel(ta('appeals.form.note'), { exact: true })
    .fill('Paylaşılan numara kargo takip numarası; ihlal yok.');
  await decision.getByRole('button', { name: ta('appeals.form.submit') }).click();
  await expect(decision).toHaveCount(0);

  // Kullanıcı: itiraz kabul edildi, bant kalktı, "İlan ver" açık.
  await user.reload();
  await expect(user.getByTestId('penalty-appeal-status')).toHaveText(tp('appealStatus.REVOKED'));
  await expect(user.getByTestId('standing-banner')).toHaveCount(0);
  await expect(user.getByTestId('nav-post-listing')).toHaveAttribute('href', /\/tr\/ilan-ver$/);

  await Promise.all([
    user.context().close(),
    moderator.context().close(),
    reviewer.context().close(),
  ]);
});

test('TR: girişsiz DSA bildirimi ilan sayfasından → e-posta doğrulaması → moderatör kuyruğu', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  await orderSeller(page);
  const title = `Sahte saat ${randomDigits(5)}`;
  const listingUrl = await publishFashion(page, title, ['SHIPPING']);

  // Giriş yapmamış ziyaretçi: ilan sayfasındaki bağlantı formu ilan seçili açar.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(listingUrl);
  await visitor.getByTestId('dsa-link').click();
  await expect(visitor.getByTestId('dsa-listing-title')).toContainText(title);
  const email = uniqueEmail('e2e-dsa');
  await visitor.getByTestId('dsa-reason-IP_INFRINGEMENT').check();
  await visitor
    .getByTestId('dsa-explanation')
    .fill('İlandaki saat tescilli bir markanın taklidi; logo ve seri numarası sahte.');
  await visitor.getByTestId('dsa-name').fill('Deniz Kaya');
  await visitor.getByTestId('dsa-email').fill(email);
  await visitor.getByTestId('dsa-good-faith').check();
  await visitor.getByTestId('dsa-submit').click();
  await expect(visitor.getByTestId('dsa-sent')).toHaveText(t('dsa.form.sent'));

  // E-posta: hesap değil bildirim alt bilgisi; bağlantı bildirimi doğrular.
  const mail = await messageWithSubject(email, te('dsaNoticeConfirm.subject'));
  expect(mail).toContain(te('footerNotice'));
  expect(mail).not.toContain(te('footer'));
  const link = extract(mail, /(https?:\/\/\S+#token=[\w.~-]+)/);
  await visitor.goto(link);
  await expect(visitor.getByTestId('dsa-confirm-success')).toContainText(t('dsa.confirm.done'));
  expect(visitor.url()).not.toContain('token=');

  // Moderatör kuyruğunda doğrulanmış bildirim.
  const moderator = await adminSession(browser, 'MODERATOR');
  await moderator.goto(`${ADMIN}/tr/tr/dsa-notices`);
  await expect(moderator.getByTestId('dsa-queue')).toContainText(title);

  // Alt bilgideki bağlantı: ilan adresi yapıştırılır; geçersiz adres reddedilir.
  await visitor.goto(`${WEB.TR}/tr`);
  await visitor.getByTestId('footer-dsa').click();
  await expect(visitor.getByTestId('dsa-listing')).toHaveValue('');
  await visitor.getByTestId('dsa-listing').fill(`${WEB.TR}/tr/arama?q=saat`);
  await visitor.getByTestId('dsa-reason-SCAM').check();
  await visitor
    .getByTestId('dsa-explanation')
    .fill('Bu adres bir ilan değil; form geçersiz adresi kabul etmemeli.');
  await visitor.getByTestId('dsa-name').fill('Deniz Kaya');
  await visitor.getByTestId('dsa-email').fill(email);
  await visitor.getByTestId('dsa-good-faith').check();
  await visitor.getByTestId('dsa-submit').click();
  await expect(visitor.getByText(t('dsa.form.listingInvalid'))).toBeVisible();

  await Promise.all([visitor.context().close(), moderator.context().close()]);
});
