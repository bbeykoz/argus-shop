import { expect, test } from '@playwright/test';
import {
  ADMIN,
  adminSession,
  blockPng,
  messages,
  PASSWORD,
  randomDigits,
  registerAndLogin,
  uniqueEmail,
  WEB,
} from './support';

/**
 * Faz 8j (ADR-0062): kullanıcı ekli destek talebi açar; görevli kuyrukta görür, üstlenir, iç not
 * ve yanıt yazar; kullanıcı yanıtlar, talebi kapatır ve 1–5 puan verir; görevli puanı görür.
 * Yüzen canlı destek düğmesi giriş yapmış kullanıcıda açılır (mesai içi taklit ya da mesai dışı).
 */

const t = messages('tr');
const ts = (key: string) => t(`support.${key}`);
const ta = messages('tr', 'admin');
const tsys = messages('tr', 'support');

test('TR: destek talebi → görevli yanıtı → kullanıcı yanıtı → kapatma → puan', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  await registerAndLogin(page, WEB.TR, 'tr', {
    email: uniqueEmail('e2e-destek'),
    password: PASSWORD,
    displayName: 'Deniz',
  });
  const subject = `Ödeme iadesi sorusu ${randomDigits(6)}`;

  // Canlı destek düğmesi her sayfada; tıklayınca açılır, mesai durumuna göre içerik gösterir.
  await page.getByTestId('live-chat-button').click();
  const panel = page.getByTestId('live-chat-panel');
  await expect(panel).toBeVisible();
  await expect(
    panel.getByTestId('live-chat-dev').or(panel.getByTestId('live-chat-unavailable')),
  ).toBeVisible();
  await panel.getByTestId('live-chat-ticket').click();
  await expect(page.getByTestId('support-new-form')).toBeVisible();

  // Boş liste, sonra ekli yeni talep.
  await page.goto(`${WEB.TR}/tr/hesabim/destek`);
  await expect(page.getByTestId('support-empty')).toBeVisible();
  await page.getByTestId('support-new').click();
  const form = page.getByTestId('support-new-form');
  await form.getByLabel(ts('form.category')).selectOption('PAYMENT');
  await form.getByLabel(ts('form.subject')).fill(subject);
  await form
    .getByLabel(ts('form.body'))
    .fill('İade ne zaman hesabıma geçer? Ekran görüntüsü ekte.');
  await form
    .getByTestId('support-attachment-input')
    .setInputFiles({ name: 'ekran.png', mimeType: 'image/png', buffer: blockPng() });
  await expect(form.getByTestId('support-attachment-list').getByRole('listitem')).toHaveCount(1);
  await form.getByTestId('support-new-submit').click();

  const messagesList = page.getByTestId('support-messages');
  await expect(page.getByRole('heading', { level: 2, name: subject })).toBeVisible();
  await expect(page.getByTestId('support-ticket-status')).toContainText(tsys('statuses.OPEN'));
  await expect(messagesList.getByTestId('support-message')).toHaveCount(1);
  await expect(messagesList.getByRole('link')).toHaveCount(1);
  const ticketUrl = page.url();

  // Görevli: atanmamış kuyrukta görür, üstlenir, iç not ve yanıt yazar.
  const admin = await adminSession(browser, 'SUPPORT');
  await admin.goto(`${ADMIN}/tr/tr/support`);
  await expect(admin.getByRole('heading', { level: 1 })).toHaveText(ta('support.title'));
  const item = admin.getByTestId('desk-item').filter({ hasText: subject });
  await item.getByRole('link', { name: subject }).click();
  await expect(admin.getByTestId('desk-ticket')).toBeVisible();
  await expect(admin.getByTestId('desk-user')).toContainText('Deniz');
  await admin.getByTestId('desk-claim').getByRole('button').click();
  await expect(admin.getByTestId('desk-release')).toBeVisible();

  const reply = admin.getByTestId('desk-reply');
  await reply.getByLabel(ta('support.reply.label')).fill('Banka kaydı kontrol edilecek.');
  await reply.getByLabel(ta('support.reply.internal')).check();
  await reply.getByTestId('desk-reply-submit').click();
  await expect(admin.locator('[data-testid="desk-message"][data-internal="true"]')).toHaveCount(1);
  await reply.getByLabel(ta('support.reply.label')).fill('İade 3 iş günü içinde kartınıza yansır.');
  await reply.getByTestId('desk-reply-submit').click();
  await expect(admin.locator('[data-testid="desk-message"][data-internal="false"]')).toHaveCount(2);
  await expect(admin.getByTestId('desk-status')).toHaveText(tsys('statuses.PENDING_USER'));

  // Kullanıcı yanıtı görür (iç not görünmez), otomatik kapanma tarihi gösterilir, yanıtlar.
  await page.goto(ticketUrl);
  await expect(page.getByTestId('support-ticket-status')).toContainText(
    tsys('statuses.PENDING_USER'),
  );
  await expect(page.getByTestId('support-auto-close')).toBeVisible();
  const staff = messagesList.locator('[data-testid="support-message"][data-author="STAFF"]');
  await expect(staff).toHaveCount(1);
  await expect(staff).toContainText('3 iş günü');
  await expect(page.getByText('Banka kaydı kontrol edilecek.')).toHaveCount(0);
  const userReply = page.getByTestId('support-reply-form');
  await userReply.getByLabel(ts('ticket.replyLabel')).fill('Teşekkürler, bekliyorum.');
  await userReply.getByTestId('support-reply-submit').click();
  await expect(
    messagesList.locator('[data-testid="support-message"][data-author="USER"]'),
  ).toHaveCount(2);
  await expect(page.getByTestId('support-ticket-status')).toContainText(tsys('statuses.OPEN'));

  // Kullanıcı kapatır; puan verir (yıldızsız gönderim reddedilir).
  await page.getByTestId('support-close-submit').click();
  await expect(page.getByTestId('support-ticket-status')).toContainText(tsys('statuses.CLOSED'));
  await expect(page.getByTestId('support-system')).toContainText(tsys('system.closedByUser'));
  await expect(page.getByTestId('support-closed')).toBeVisible();
  const rating = page.getByTestId('support-rating-form');
  await rating.getByTestId('support-rating-submit').click();
  await expect(rating.getByRole('alert').first()).toBeVisible();
  await rating.getByTestId('support-star-5').check({ force: true });
  await rating.getByLabel(ts('rating.comment')).fill('Hızlı ve net yanıt.');
  await rating.getByTestId('support-rating-submit').click();
  await expect(page.getByTestId('support-rated')).toContainText('Hızlı ve net yanıt.');
  await expect(page.getByTestId('support-rating-form')).toHaveCount(0);

  // Liste: açık sekmesi boş, kapalılarda talep var.
  await page.goto(`${WEB.TR}/tr/hesabim/destek`);
  await expect(page.getByTestId('support-empty')).toBeVisible();
  await page.goto(`${WEB.TR}/tr/hesabim/destek?view=closed`);
  await expect(page.getByTestId('support-ticket').filter({ hasText: subject })).toHaveCount(1);

  // Görevli: kapalı talep, puan ve yorum.
  await admin.reload();
  await expect(admin.getByTestId('desk-status')).toHaveText(tsys('statuses.CLOSED'));
  await expect(admin.getByTestId('desk-rating')).toContainText('Hızlı ve net yanıt.');
  await expect(admin.getByTestId('desk-reply')).toHaveCount(0);
  await admin.context().close();
});
