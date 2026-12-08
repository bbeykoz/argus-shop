import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { expect, type Page } from '@playwright/test';

export const WEB = {
  TR: process.env.E2E_WEB_TR ?? 'http://tr.localhost:3000',
  BG: process.env.E2E_WEB_BG ?? 'http://bg.localhost:3000',
} as const;
/** Yönetim paneli (tek alan adı; market adreste: /tr/bg/catalog). */
export const ADMIN = process.env.E2E_ADMIN ?? 'http://localhost:3001';
const MAILPIT = process.env.E2E_MAILPIT ?? 'http://localhost:8025';

type Messages = Record<string, unknown>;

/** Arayüz metinleri çeviri dosyalarından okunur: test, sabit metne değil anahtara bağlıdır. */
export function messages(locale: 'tr' | 'bg' | 'en', namespace = 'web') {
  const read = (name: string) =>
    JSON.parse(
      readFileSync(
        new URL(`../../../packages/i18n/locales/${locale}/${name}.json`, import.meta.url),
        'utf8',
      ),
    ) as Messages;
  const root = read(namespace);
  return (path: string): string => {
    const value = path.split('.').reduce<unknown>((node, key) => (node as Messages)?.[key], root);
    if (typeof value !== 'string') throw new Error(`Çeviri yok: ${namespace}.${path}`);
    return value;
  };
}

/**
 * Arama dizini veritabanının ~1 sn gerisindedir (ADR-0019): sayfa, öğe görünene kadar yeniden
 * yüklenir.
 */
export async function untilIndexed(page: Page, visible: () => ReturnType<Page['getByText']>) {
  await expect(async () => {
    await page.reload();
    await expect(visible()).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
}

export function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

/** Çakışmasın diye rastgele abone numarası. */
export function randomDigits(length: number): string {
  return Array.from({ length }, () => Math.floor(Math.random() * 10)).join('');
}

interface MailpitMessage {
  readonly ID: string;
}

/** Alıcıya gelen son iletinin düz metni (gelene kadar bekler). */
export async function lastMessageTo(address: string): Promise<string> {
  const query = encodeURIComponent(`to:"${address}"`);
  let id: string | undefined;
  await expect
    .poll(
      async () => {
        const response = await fetch(`${MAILPIT}/api/v1/search?query=${query}`);
        const body = (await response.json()) as { messages: MailpitMessage[] };
        id = body.messages[0]?.ID;
        return id;
      },
      { timeout: 15_000 },
    )
    .toBeTruthy();
  const message = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as {
    Text: string;
  };
  return message.Text;
}

export function extract(text: string, pattern: RegExp): string {
  const match = text.match(pattern);
  if (!match) throw new Error(`Bulunamadı: ${pattern}`);
  return match[1] ?? match[0];
}

export interface Account {
  readonly email: string;
  readonly password: string;
  readonly displayName: string;
}

/** Kayıt → e-postadaki bağlantıyla doğrulama → giriş. Hesabım sayfasında biter. */
export async function registerAndLogin(
  page: Page,
  base: string,
  locale: 'tr' | 'bg' | 'en',
  account: Account,
): Promise<void> {
  const t = messages(locale);
  await page.goto(`${base}/${locale}`);
  await page
    .getByRole('link', { name: t('nav.register') })
    .first()
    .click();
  await page.getByLabel(t('auth.register.displayName'), { exact: true }).fill(account.displayName);
  await page.getByLabel(t('auth.register.email'), { exact: true }).fill(account.email);
  await page.getByLabel(t('auth.register.password'), { exact: true }).fill(account.password);
  await page.getByLabel(t('auth.register.acceptTerms'), { exact: true }).check();
  await page.getByRole('button', { name: t('auth.register.submit') }).click();
  await expect(page.getByTestId('register-sent')).toBeVisible();

  const mail = await lastMessageTo(account.email);
  const link = extract(mail, /(https?:\/\/\S+#token=[\w.~-]+)/);
  expect(link.startsWith(`${base}/${locale}/`)).toBe(true);
  await page.goto(link);
  await expect(page.getByTestId('verify-success')).toBeVisible();
  // Token adres çubuğundan silinir.
  expect(page.url()).not.toContain('token=');

  await page
    .getByRole('link', { name: t('nav.login') })
    .last()
    .click();
  await page.getByLabel(t('auth.login.email'), { exact: true }).fill(account.email);
  await page.getByLabel(t('auth.login.password'), { exact: true }).fill(account.password);
  await page.getByRole('button', { name: t('auth.login.submit') }).click();
  await expect(page.getByRole('heading', { level: 1, name: t('account.title') })).toBeVisible();
}

/** RFC 6238 TOTP (SHA-1, 6 hane, 30 sn): kimlik doğrulama uygulamasının yerine. */
export function totp(secretBase32: string, now = Date.now()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const char of secretBase32.replace(/=+$/, '').toUpperCase()) {
    bits += alphabet.indexOf(char).toString(2).padStart(5, '0');
  }
  const key = Buffer.from(bits.match(/.{8}/g)?.map((byte) => parseInt(byte, 2)) ?? []);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 30_000)));
  const hmac = createHmac('sha1', key).update(counter).digest();
  const offset = (hmac[hmac.length - 1] ?? 0) & 0xf;
  const value = hmac.readUInt32BE(offset) & 0x7fffffff;
  return String(value % 1_000_000).padStart(6, '0');
}

/**
 * Sitedeki Güvenlik sayfasından 2FA'yı açar; TOTP sırrını döner. Hesabım sayfasından başlar.
 */
export async function enableTwoFactor(page: Page, locale: 'tr' | 'bg'): Promise<string> {
  const t = messages(locale);
  await accountNav(page, locale, 'security').click();
  await page.getByRole('button', { name: t('security.start') }).click();
  const secret = (await page.getByTestId('totp-secret').textContent())?.trim() ?? '';
  await page.getByLabel(t('security.code'), { exact: true }).fill(totp(secret));
  await page.getByRole('button', { name: t('security.enable') }).click();
  await expect(page.getByTestId('recovery-codes').getByRole('listitem').first()).toBeVisible();
  return secret;
}

/**
 * Personel rolü verir: API konteynerindeki yönetim komutuyla (ADR-0010). Compose yığını bu
 * makinede çalışıyor olmalı (yerelde ve CI'da öyle).
 */
export function grantRole(email: string, role: string, markets: string): void {
  execFileSync(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'api',
      'node',
      'dist/cli.js',
      'grant-role',
      '--email',
      email,
      '--role',
      role,
      '--markets',
      markets,
    ],
    { cwd: new URL('../../../', import.meta.url).pathname, stdio: 'pipe' },
  );
}

/** Hesap sayfasının yan menüsü (başlıktaki "Hesabım" bağlantısıyla karışmasın). */
export function accountNav(page: Page, locale: 'tr' | 'bg', item: string) {
  const t = messages(locale);
  return page
    .getByRole('navigation', { name: t('account.title') })
    .getByRole('link', { name: t(`account.nav.${item}`), exact: true });
}

export async function verifyPhone(page: Page, locale: 'tr' | 'bg', local: string, e164: string) {
  const t = messages(locale);
  await accountNav(page, locale, 'phone').click();
  await page.getByLabel(t('phone.phone'), { exact: true }).fill(local);
  await page.getByRole('button', { name: t('phone.send') }).click();
  // Geliştirme SMS sağlayıcısı mesajı Mailpit'e <numara>@sms.argus.localhost olarak bırakır.
  const sms = await lastMessageTo(`${e164.replace('+', '')}@sms.argus.localhost`);
  const code = sms.match(/\b(\d{6})\b/)?.[1] ?? '';
  await page.getByLabel(t('phone.code'), { exact: true }).fill(code);
  await page.getByRole('button', { name: t('phone.verify') }).click();
  // Sayfa yeniden çizilir ve doğrulanmış numara gösterilir.
  await expect(page.getByTestId('phone-verified')).toContainText(e164);
}

/**
 * Rastgele renkli 8×8 bloktan oluşan PNG. Her çağrıda farklıdır: kopya fotoğraf tespiti
 * (dHash) önceki test koşularının ilanlarıyla eşleştirmez; düz bloklar OCR'a yazı vermez.
 */
export function blockPng(width = 640, height = 480): Buffer {
  const colors = Array.from({ length: 64 }, () =>
    Array.from({ length: 3 }, () => Math.floor(Math.random() * 256)),
  );
  const row = width * 3 + 1;
  const raw = Buffer.alloc(row * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const color = colors[Math.floor((y * 8) / height) * 8 + Math.floor((x * 8) / width)]!;
      raw.set(color, y * row + 1 + x * 3);
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit derinliği
  header[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export const PASSWORD = 'E2e-Test-Parola-2026';

/** Telefonu doğrulanmış BG satıcısı bir e-pin ilanı yayınlar; ilan sayfasının adresini döner. */
export async function publishEpin(page: Page, title: string): Promise<string> {
  const t = messages('bg');
  await registerAndLogin(page, WEB.BG, 'bg', {
    email: uniqueEmail('e2e-satici-bg'),
    password: PASSWORD,
    displayName: 'Георги',
  });
  const subscriber = `88${randomDigits(7)}`;
  await verifyPhone(page, 'bg', `0${subscriber}`, `+359${subscriber}`);

  await page.getByTestId('nav-post-listing').click();
  await page
    .getByTestId('category-level')
    .getByRole('button', { name: 'Игри и дигитални продукти' })
    .click();
  await page.getByTestId('category-level').getByRole('button', { name: 'Е-пин кодове' }).click();
  await page.getByLabel(t('wizard.details.titleLabel'), { exact: true }).fill(title);
  await page
    .getByLabel(t('wizard.details.descriptionLabel'), { exact: true })
    .fill('Моментална доставка на кода след плащане през платформата.');
  await page
    .getByLabel('Доставка', { exact: true })
    .selectOption({ label: 'Моментална автоматична доставка' });
  await page.getByLabel('Игра', { exact: true }).selectOption({ label: 'Valorant' });
  await page.getByLabel('Пакет / стойност', { exact: true }).fill('1000 VP');
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=photos/);
  await page.getByTestId('step-next').click();
  await page.getByLabel(t('wizard.price.label'), { exact: true }).fill('12,50');
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=delivery/);
  await page.getByTestId('safe-payment').check();
  await page.getByTestId('step-next').click();
  await page.getByTestId('publish').click();
  await expect(page.getByTestId('published-notice')).toBeVisible();

  // İlanlarım'daki başlık ilan sayfasına götürür.
  await page.getByTestId('my-listings').getByRole('link', { name: title }).click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  return page.url();
}
