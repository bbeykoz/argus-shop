import { expect, test, type Page } from '@playwright/test';
import { adminSession, messages, orderSeller, publishFashion, randomDigits, WEB } from './support';

/** Rakip 3b (ADR-0123): video yüklenir, sunucuda dönüşür, panelden onaylanınca ilanda görünür. */
const t = messages('bg');
const ta = messages('tr', 'admin');

/** Tarayıcının kendi kaydı: süresi yazılmamış gerçek bir WebM dosyası. */
async function recordVideo(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    const context = canvas.getContext('2d')!;
    const recorder = new MediaRecorder(canvas.captureStream(25), { mimeType: 'video/webm' });
    const parts: Blob[] = [];
    recorder.ondataavailable = (event) => parts.push(event.data);
    const stopped = new Promise((resolve) => (recorder.onstop = resolve));
    recorder.start();
    for (let i = 0; i < 40; i++) {
      context.fillStyle = `hsl(${i * 9} 70% 50%)`;
      context.fillRect(0, 0, 640, 360);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    recorder.stop();
    await stopped;
    const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
    let text = '';
    for (const byte of bytes) text += String.fromCharCode(byte);
    return btoa(text);
  });
  return Buffer.from(base64, 'base64');
}

test('BG: satıcı video ekler, moderatör onaylar, ilan sayfasında oynar', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  const title = `Видео ${randomDigits(6)}`;
  await orderSeller(page, 'BG');
  const listingUrl = await publishFashion(page, title, ['SHIPPING'], 'BG');
  const id = new URL(listingUrl).pathname.slice(-36);
  await expect(page.getByTestId('gallery-video-open')).toHaveCount(0);

  await page.goto(`${WEB.BG}/bg/publikuvay-obyava/${id}?step=photos`);
  const field = page.getByTestId('video-field');
  // Sınırlar yüklemeden önce söylenir.
  await page.getByTestId('video-input').setInputFiles({
    name: 'video.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('x'),
  });
  await expect(field.getByRole('alert')).toHaveText(t('wizard.video.type'));

  await page
    .getByTestId('video-input')
    .setInputFiles({ name: 'zapis.webm', mimeType: 'video/webm', buffer: await recordVideo(page) });
  await expect(field).toHaveAttribute('data-status', 'PENDING_REVIEW', { timeout: 90_000 });
  // Onaydan önce ilanda yok.
  await page.goto(listingUrl);
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(page.getByTestId('gallery-video-open')).toHaveCount(0);

  const admin = await adminSession(browser, 'MODERATOR', 'BG');
  await admin
    .getByRole('navigation', { name: ta('nav.label') })
    .getByRole('link', { name: ta('nav.videos'), exact: true })
    .click();
  const item = admin.getByTestId('video-queue-item').filter({ hasText: title });
  await expect(item.locator('video')).toBeVisible();
  await expect(
    item.getByRole('list', { name: ta('videos.frames') }).locator('img'),
  ).not.toHaveCount(0);
  await item.getByTestId('approve-video').getByRole('button').click();
  await expect(item).toHaveCount(0);

  // Herkese açık ilan sayfası kısa süre önbellektedir.
  const open = page.getByTestId('gallery-video-open');
  await expect(async () => {
    await page.goto(listingUrl);
    await expect(open).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 120_000 });
  await open.click();
  const video = page.getByTestId('gallery-video');
  await expect(video).toBeVisible();
  const source = await page.request.get((await video.getAttribute('src'))!);
  expect(source.status()).toBe(200);
  expect(source.headers()['content-type']).toBe('video/mp4');
});
