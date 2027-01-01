import { execFileSync } from 'node:child_process';
import { createHmac, randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { expect, type Browser, type Page } from '@playwright/test';

export const WEB = {
  TR: process.env.E2E_WEB_TR ?? 'http://tr.localhost:3000',
  BG: process.env.E2E_WEB_BG ?? 'http://bg.localhost:3000',
} as const;
/** Yönetim paneli (tek alan adı; market adreste: /tr/bg/catalog). */
/** Marketin varsayılan dili. */
const LOCALE = { TR: 'tr', BG: 'bg' } as const;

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
  return `${prefix}-${Date.now()}-${randomInt(1_000_000)}@example.com`;
}

/** Çakışmasın diye rastgele abone numarası. */
export function randomDigits(length: number): string {
  return Array.from({ length }, () => randomInt(10)).join('');
}

interface MailpitMessage {
  readonly ID: string;
}

/** Konusu `subject` olan son iletinin düz metni (gelene kadar bekler). */
export async function messageWithSubject(address: string, subject: string): Promise<string> {
  const query = encodeURIComponent(`to:"${address}" subject:"${subject}"`);
  let id: string | undefined;
  await expect
    .poll(
      async () => {
        const response = await fetch(`${MAILPIT}/api/v1/search?query=${query}`);
        const body = (await response.json()) as { messages: MailpitMessage[] };
        id = body.messages[0]?.ID;
        return id;
      },
      { timeout: 30_000 },
    )
    .toBeTruthy();
  const message = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as {
    Text: string;
  };
  return message.Text;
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
  // Onay yazısı yasal metin bağlantıları içerir (Faz 9a): kutu adıyla bulunur.
  await page.locator('input[name="acceptTerms"]').check();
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

/** Başlıktaki dil ve tema penceresi. */
async function openPreferences(page: Page) {
  const panel = page.getByTestId('preferences-panel');
  if (!(await panel.isVisible())) await page.getByTestId('preferences-open').click();
  await expect(panel).toBeVisible();
  return panel;
}

export async function chooseTheme(page: Page, theme: 'space' | 'light' | 'dark') {
  // Tema düğmesi sayfa etkileşime hazır olunca çalışır.
  await expect(async () => {
    const panel = await openPreferences(page);
    await panel.getByTestId(`preferences-theme-${theme}`).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme, { timeout: 500 });
  }).toPass();
  await page.keyboard.press('Escape');
}

export async function chooseLanguage(page: Page, locale: 'tr' | 'bg' | 'en') {
  const panel = await openPreferences(page);
  await panel.getByTestId(`preferences-locale-${locale}`).click();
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
  const colors = Array.from({ length: 64 }, () => Array.from({ length: 3 }, () => randomInt(256)));
  return png(
    width,
    height,
    (x, y) => colors[Math.floor((y * 8) / height) * 8 + Math.floor((x * 8) / width)]!,
  );
}

/**
 * Tek nesneli çizim (açık zeminde kırmızı top, mavi masa): görsel model renkli kareleri birbirinden
 * ayıramaz, bunu ayırır (ADR-0124). Hafif ton farkları her çağrıda değişir: kopya fotoğraf tespiti
 * önceki denemenin ilanıyla eşleştirmez.
 */
export function ballPng(width = 640, height = 480): Buffer {
  const tones = Array.from({ length: 64 }, () => randomInt(24));
  return png(width, height, (x, y) => {
    const tone = tones[Math.floor((y * 8) / height) * 8 + Math.floor((x * 8) / width)]!;
    const ball = Math.hypot(x - width / 2, y - height * 0.42) < height * 0.28;
    const color = ball ? [200, 30, 40] : y > height * 0.7 ? [40, 70, 150] : [230, 228, 222];
    return color.map((value) => value + tone);
  });
}

function png(
  width: number,
  height: number,
  colorAt: (x: number, y: number) => readonly number[],
): Buffer {
  const row = width * 3 + 1;
  const raw = Buffer.alloc(row * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      raw.set(colorAt(x, y), y * row + 1 + x * 3);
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
  await page.getByLabel('Игра / платформа', { exact: true }).selectOption({ label: 'Valorant' });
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

/** Otomobil ilanı (verilmezse Renault Clio, 2019); fotoğraflı, İstanbul Kadıköy. */
export async function publishCar(
  page: Page,
  title: string,
  car: {
    readonly km: string;
    readonly brand?: string;
    readonly series?: string;
    readonly model?: string;
    readonly power?: string;
    readonly price?: string;
    readonly swap?: boolean;
  },
) {
  const t = messages('tr');
  await page.getByTestId('nav-post-listing').click();
  const levels = page.getByTestId('category-level');
  await levels.getByRole('button', { name: 'Vasıta', exact: true }).click();
  await levels.getByRole('button', { name: 'Otomobil', exact: true }).click();
  await page.getByLabel(t('wizard.details.titleLabel'), { exact: true }).fill(title);
  await page
    .getByLabel(t('wizard.details.descriptionLabel'), { exact: true })
    .fill('Bakımları yetkili serviste yapıldı, değişen parça yok. Takas düşünmüyorum.');
  await page.getByLabel('Marka', { exact: true }).selectOption({ label: car.brand ?? 'Renault' });
  await page.getByLabel('Seri', { exact: true }).selectOption({ label: car.series ?? 'Clio' });
  if (car.model) {
    await page.getByLabel(/^Model/).selectOption({ label: car.model });
  }
  if (car.power) await page.getByLabel(/^Motor gücü/).fill(car.power);
  await page.getByLabel('Yıl', { exact: true }).fill('2019');
  await page.getByLabel('Kilometre', { exact: true }).fill(car.km);
  await page.getByLabel('Yakıt', { exact: true }).selectOption({ label: 'Dizel' });
  await page.getByLabel('Vites', { exact: true }).selectOption({ label: 'Manuel' });
  await finishListing(page, car.price ?? '925.000', car.swap);
}

/** Satılık daire yayınlar (İstanbul / Kadıköy). */
export async function publishHome(
  page: Page,
  title: string,
  home: { readonly area: string; readonly price: string },
) {
  const t = messages('tr');
  await page.getByTestId('nav-post-listing').click();
  const levels = page.getByTestId('category-level');
  for (const name of ['Emlak', 'Konut', 'Satılık']) {
    await levels.getByRole('button', { name, exact: true }).click();
  }
  await page.getByLabel(t('wizard.details.titleLabel'), { exact: true }).fill(title);
  await page
    .getByLabel(t('wizard.details.descriptionLabel'), { exact: true })
    .fill('Metroya beş dakika, ebeveyn banyolu, güney cepheli. Tapusu hazır.');
  await page.getByLabel('Emlak tipi', { exact: true }).selectOption({ label: 'Daire' });
  await page.getByLabel(/^Oda sayısı/).selectOption({ label: '3+1' });
  await page.getByLabel(/^Alan/).fill(home.area);
  await finishListing(page, home.price);
}

/** Sihirbazın ayrıntıdan sonrası: fotoğraf, fiyat, İstanbul / Kadıköy, elden teslim, yayın. */
async function finishListing(page: Page, price: string, swap = false) {
  const t = messages('tr');
  const tListing = messages('tr', 'listing');
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=photos/);
  await page
    .getByTestId('photo-input')
    .setInputFiles({ name: 'ilan.png', mimeType: 'image/png', buffer: blockPng() });
  await expect(page.getByTestId('photo-item')).toHaveAttribute('data-status', 'READY', {
    timeout: 30_000,
  });
  await page.getByTestId('step-next').click();
  await page.getByLabel(t('wizard.price.label'), { exact: true }).fill(price);
  if (swap) await page.getByLabel(t('wizard.price.swap'), { exact: true }).check();
  await page.getByTestId('step-next').click();
  await page.getByLabel(t('wizard.location.levels.TR.1'), { exact: true }).selectOption({
    label: 'İstanbul',
  });
  const district = page.getByLabel(t('wizard.location.levels.TR.2'), { exact: true });
  await expect(district.locator('option', { hasText: 'Kadıköy' })).toHaveCount(1);
  await district.selectOption({ label: 'Kadıköy' });
  await page.getByTestId('step-next').click();
  await page.getByLabel(tListing('delivery.PICKUP'), { exact: true }).check();
  await page.getByTestId('step-next').click();
  await page.getByTestId('publish').click();
  await expect(page.getByTestId('published-notice')).toBeVisible();
}

/** API (geliştirme kargo taklidini ilerletmek için). */
export const API = process.env.E2E_API ?? 'http://localhost:4000';

/** Geçerli sağlama haneli rastgele T.C. kimlik numarası (kimlik hash'i tekil olmalı). */
export function randomTckn(): string {
  const d = [1 + randomInt(9), ...Array.from({ length: 8 }, () => randomInt(10))];
  const odd = d[0]! + d[2]! + d[4]! + d[6]! + d[8]!;
  const even = d[1]! + d[3]! + d[5]! + d[7]!;
  const d10 = (((odd * 7 - even) % 10) + 10) % 10;
  const d11 = (d.reduce((a, b) => a + b, 0) + d10) % 10;
  return [...d, d10, d11].join('');
}

/** Geçerli sağlama haneli rastgele vergi kimlik numarası (GİB algoritması; özet tekil olmalı). */
export function randomVkn(): string {
  const d = Array.from({ length: 9 }, () => randomInt(10));
  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    const tmp = (d[i]! + 9 - i) % 10;
    let v = (tmp * 2 ** (9 - i)) % 9;
    if (tmp !== 0 && v === 0) v = 9;
    sum += v;
  }
  return [...d, (10 - (sum % 10)) % 10].join('');
}

const weighted = (digits: string, weights: readonly number[]) =>
  weights.reduce((sum, weight, i) => sum + weight * Number(digits[i]), 0) % 11;

/** Geçerli sağlama haneli rastgele ЕГН ve içindeki doğum tarihi (özet tekil olmalı). */
export function randomEgn(): { readonly id: string; readonly birthDate: string } {
  const two = (n: number) => String(n).padStart(2, '0');
  const year = two(60 + randomInt(40));
  const month = two(1 + randomInt(12));
  const day = two(1 + randomInt(28));
  const digits = `${year}${month}${day}${randomDigits(3)}`;
  const check = weighted(digits, [2, 4, 8, 5, 10, 9, 7, 3, 6]) % 10;
  return { id: `${digits}${check}`, birthDate: `19${year}-${month}-${day}` };
}

/** Geçerli sağlama haneli rastgele ЕИК (9 hane). */
export function randomEik(): string {
  const digits = randomDigits(8);
  const first = weighted(digits, [1, 2, 3, 4, 5, 6, 7, 8]);
  const check = first < 10 ? first : weighted(digits, [3, 4, 5, 6, 7, 8, 9, 10]) % 10;
  return `${digits}${check}`;
}

/** Geçerli kontrol haneli rastgele IBAN (mod 97). */
export function randomIban(market: 'TR' | 'BG'): string {
  const bban = market === 'TR' ? `000610${randomDigits(16)}` : `BNBG9661${'10'}${randomDigits(8)}`;
  let rest = 0;
  // Harfler sayıya çevrilir: A=10 … Z=35.
  for (const char of `${bban}${market}00`) {
    for (const digit of String(parseInt(char, 36))) rest = (rest * 10 + Number(digit)) % 97;
  }
  return `${market}${String(98 - rest).padStart(2, '0')}${bban}`;
}

/**
 * Güvenli ödemeyle satışa hazırlık (KYC 2 + ödeme kuruluşu satıcı hesabı): kimlik, IBAN ve
 * satıcı hesabı Doğrulama sayfasından. Telefon önceden doğrulanmış olmalı.
 */
export async function prepareSeller(
  page: Page,
  name: { first: string; last: string },
  market: 'TR' | 'BG' = 'TR',
) {
  const locale = LOCALE[market];
  const t = messages(locale);
  const identity = market === 'TR' ? { id: randomTckn(), birthDate: '1990-01-15' } : randomEgn();
  await accountNav(page, locale, 'verification').click();
  await page
    .getByLabel(t(`verification.identity.nationalId.${market === 'TR' ? 'TCKN' : 'EGN'}`), {
      exact: true,
    })
    .fill(identity.id);
  await page.getByLabel(t('verification.identity.firstName'), { exact: true }).fill(name.first);
  await page.getByLabel(t('verification.identity.lastName'), { exact: true }).fill(name.last);
  await page
    .getByLabel(t('verification.identity.birthDate'), { exact: true })
    .fill(identity.birthDate);
  await page.getByRole('button', { name: t('verification.identity.submit') }).click();
  await expect(page.getByText(t('verification.identity.verified')).first()).toBeVisible();
  await page.getByLabel(t('verification.bank.iban'), { exact: true }).fill(randomIban(market));
  await page
    .getByLabel(t('verification.bank.holder'), { exact: true })
    .fill(`${name.first} ${name.last}`);
  await page.getByRole('button', { name: t('verification.bank.add') }).click();
  await expect(page.getByTestId('bank-accounts').locator('li')).toHaveCount(1);
  await page.getByTestId('seller-account-submit').click();
  await expect(page.getByTestId('seller-account-status')).toHaveText(
    t('verification.seller.status.ACTIVE'),
  );
}

/** Moda ilanı formunun markete göre değerleri (kategori ve konum adları tohum verisinden). */
const FASHION = {
  TR: {
    locale: 'tr',
    search: 'kadin moda',
    condition: ['Kullanım durumu', 'Az kullanılmış'],
    size: 'Beden',
    price: '1.250,50',
    places: ['İstanbul', 'Kadıköy'],
  },
  BG: {
    locale: 'bg',
    search: 'Дамска мода',
    condition: ['Състояние', 'Малко ползван'],
    size: 'Размер',
    price: '1250,50',
    places: ['София (столица)', 'Столична'],
  },
} as const;

/**
 * Moda ilanı (fotoğraflı, Güvenli Öde açık) yayınlar; ilan sayfasının adresini döner. TR'de
 * İstanbul/Kadıköy, BG'de Sofya; arayüz marketin varsayılan dilinde.
 */
export async function publishFashion(
  page: Page,
  title: string,
  delivery: readonly ('SHIPPING' | 'PICKUP')[],
  market: 'TR' | 'BG' = 'TR',
  photo = blockPng(),
  search: string = FASHION[market].search,
): Promise<string> {
  const f = FASHION[market];
  const t = messages(f.locale);
  const tListing = messages(f.locale, 'listing');
  await page.getByTestId('nav-post-listing').click();
  await page.getByLabel(t('wizard.category.search'), { exact: true }).fill(search);
  await page.getByTestId('category-results').getByRole('button').first().click();
  await page.getByLabel(t('wizard.details.titleLabel'), { exact: true }).fill(title);
  await page
    .getByLabel(t('wizard.details.descriptionLabel'), { exact: true })
    .fill('Bir kez giyildi, lekesi ve yırtığı yok. Güvenli ödemeyle satıyorum.');
  await page.getByLabel(f.condition[0], { exact: true }).selectOption({ label: f.condition[1] });
  await page.getByLabel(f.size, { exact: true }).selectOption({ label: 'M' });
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=photos/);
  await page
    .getByTestId('photo-input')
    .setInputFiles({ name: 'urun.png', mimeType: 'image/png', buffer: photo });
  await expect(page.getByTestId('photo-item')).toHaveAttribute('data-status', 'READY', {
    timeout: 30_000,
  });
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=price/);
  await page.getByLabel(t('wizard.price.label'), { exact: true }).fill(f.price);
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=location/);
  await page
    .getByLabel(t(`wizard.location.levels.${market}.1`), { exact: true })
    .selectOption({ label: f.places[0] });
  const district = page.getByLabel(t(`wizard.location.levels.${market}.2`), { exact: true });
  await expect(district.locator('option', { hasText: f.places[1] })).toHaveCount(1);
  await district.selectOption({ label: f.places[1] });
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=delivery/);
  for (const option of delivery) {
    await page.getByLabel(tListing(`delivery.${option}`), { exact: true }).check();
  }
  await page.getByTestId('safe-payment').check();
  if (market === 'TR' && delivery.includes('SHIPPING')) {
    // "Elinize geçecek": %5 komisyon (1.250,50 → 62,53), kargoyu alıcı öder.
    await expect(page.getByTestId('earnings')).toContainText('1.187,97');
  }
  await page.getByTestId('step-next').click();
  await expect(page).toHaveURL(/step=preview/);
  await page.getByTestId('publish').click();
  await expect(page.getByTestId('published-notice')).toBeVisible();
  await page.getByTestId('my-listings').getByRole('link', { name: title }).click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  return page.url();
}

/** Kargolu satış için hazır satıcı: kayıt, telefon, satıcı bilgileri. E-postayı döner. */
export async function orderSeller(page: Page, market: 'TR' | 'BG' = 'TR'): Promise<string> {
  const locale = LOCALE[market];
  const name =
    market === 'TR' ? { first: 'Ayşe', last: 'Yılmaz' } : { first: 'Мария', last: 'Петрова' };
  const email = uniqueEmail(`e2e-satici-${locale}`);
  await registerAndLogin(page, WEB[market], locale, {
    email,
    password: PASSWORD,
    displayName: name.first,
  });
  const subscriber = market === 'TR' ? `532${randomDigits(7)}` : `88${randomDigits(7)}`;
  await verifyPhone(
    page,
    locale,
    `0${subscriber}`,
    `${market === 'TR' ? '+90' : '+359'}${subscriber}`,
  );
  await prepareSeller(page, name, market);
  return email;
}

/** Ayrı tarayıcı bağlamında, telefonu doğrulanmış alıcı. */
export async function orderBuyer(browser: Browser, market: 'TR' | 'BG' = 'TR'): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  const locale = market === 'TR' ? 'tr' : 'bg';
  await registerAndLogin(page, WEB[market], locale, {
    email: uniqueEmail(`e2e-alici-${locale}`),
    password: PASSWORD,
    displayName: 'Mehmet',
  });
  const subscriber = market === 'TR' ? `533${randomDigits(7)}` : `89${randomDigits(7)}`;
  const code = market === 'TR' ? '+90' : '+359';
  await verifyPhone(page, locale, `0${subscriber}`, `${code}${subscriber}`);
  return page;
}

/** Geliştirme kargo firmasının imzalı takip bildirimleri. */
export async function advanceShipment(
  market: 'tr' | 'bg',
  tracking: string,
  statuses: readonly string[],
) {
  for (const status of statuses) {
    const response = await fetch(`${API}/v1/dev/shipments/${market}/${tracking}/advance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    expect(response.status).toBe(200);
  }
}

/** Ödeme kuruluşunun (taklit) sayfasında öder; sipariş sayfasına dönülür. */
export async function payOnProviderPage(page: Page, amount: RegExp): Promise<void> {
  await expect(page.getByTestId('dev-payment')).toBeVisible();
  await expect(page.getByTestId('dev-payment-amount')).toHaveText(amount);
  await page.getByTestId('dev-pay-success').click();
  await expect(page.getByTestId('order-page')).toBeVisible();
  await expect(page.getByTestId('order-status')).toHaveText(messages('tr')('orders.status.PAID'));
}

/**
 * Yönetim paneline personel oturumu: ayrı bağlamda sitede kayıt + 2FA, yönetim komutuyla rol,
 * panelde şifre ve TOTP ile giriş. Panel sayfasını döner.
 */
export async function adminSession(
  browser: Browser,
  role: string,
  market: 'TR' | 'BG' = 'TR',
): Promise<Page> {
  const email = uniqueEmail(`e2e-${role.toLowerCase()}`);
  const site = await (await browser.newContext()).newPage();
  await registerAndLogin(site, WEB.TR, 'tr', { email, password: PASSWORD, displayName: 'Selin' });
  const secret = await enableTwoFactor(site, 'tr');
  await site.context().close();
  grantRole(email, role, market);
  return adminLogin(browser, email, secret, market);
}

/** Rolü verilmiş, 2FA'sı açık hesapla yönetim paneline giriş (yeni tarayıcı bağlamı). */
export async function adminLogin(
  browser: Browser,
  email: string,
  secret: string,
  market: 'TR' | 'BG' = 'TR',
): Promise<Page> {
  const ta = messages('tr', 'admin');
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

/**
 * Siparişin defter kayıtlarının hesap türüne göre toplamı (alt birim). Compose yığınındaki
 * veritabanından okunur (yük testi yığınında `E2E_DB_PREFIX=argus_bench`); kayıtlar
 * değiştirilemez olduğundan test yalnızca okur.
 */
export function ledgerByType(market: 'tr' | 'bg', orderId: string): Record<string, number> {
  const uuid = orderId.replace(/^(tr|bg)_/, '');
  if (!/^[0-9a-f-]{36}$/.test(uuid)) throw new Error(`Geçersiz sipariş: ${orderId}`);
  const sql = `SELECT a.type, SUM(p."amountMinor") FROM "Posting" p
    JOIN "JournalEntry" e ON e.id = p."entryId" JOIN "LedgerAccount" a ON a.id = p."accountId"
    WHERE e."orderId" = '${uuid}' GROUP BY a.type`;
  const out = execFileSync(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'postgres',
      'psql',
      '-U',
      'argus',
      '-d',
      `${process.env.E2E_DB_PREFIX ?? 'argus'}_${market}`,
      '-At',
      '-F',
      '=',
      '-c',
      sql,
    ],
    { cwd: new URL('../../../', import.meta.url).pathname, stdio: 'pipe' },
  ).toString();
  return Object.fromEntries(
    out
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [type, sum] = line.split('=');
        return [type ?? '', Number(sum)];
      }),
  );
}

/** Kurumsal satıcının adresi, markete göre. */
const BUSINESS = {
  TR: { address: 'Bağdat Cad. No: 10', city: 'İstanbul' },
  BG: { address: 'бул. Витоша 10', city: 'София' },
} as const;

/**
 * Onaylı kurumsal satıcı (KYC 3): satıcı hazırlığı, kurumsal bilgiler ve belge, risk
 * görevlisinin onayı. Ayrı bağlamdaki satıcı sayfasını döner.
 */
export async function businessSeller(
  browser: Browser,
  legalName: string,
  market: 'TR' | 'BG' = 'TR',
): Promise<Page> {
  const t = messages(LOCALE[market]);
  const ta = messages('tr', 'admin');
  const seller = await (await browser.newContext()).newPage();
  await orderSeller(seller, market);
  await accountNav(seller, LOCALE[market], 'verification').click();
  // BG'de aynı sayfada DAC7 vergi formu da var: alanlar şirket formunun içinde aranır.
  const company = seller.locator('form', { has: seller.locator('[name="taxIdType"]') });
  const fill = (field: string, value: string) =>
    company.getByLabel(t(`verification.business.${field}`), { exact: true }).fill(value);
  await fill('taxId', market === 'TR' ? randomVkn() : randomEik());
  await fill('legalName', legalName);
  await fill('address', BUSINESS[market].address);
  await fill('city', BUSINESS[market].city);
  await seller.getByRole('button', { name: t('verification.business.save') }).click();
  await expect(seller.getByText(t('verification.business.saved'))).toBeVisible();
  await seller.getByLabel(t('verification.business.document'), { exact: true }).setInputFiles({
    name: 'vergi-levhasi.png',
    mimeType: 'image/png',
    buffer: blockPng(),
  });
  await seller.getByRole('button', { name: t('verification.business.submit') }).click();
  await expect(seller.getByTestId('business-status')).toContainText(
    t('verification.business.status.PENDING'),
  );

  const risk = await adminSession(browser, 'RISK', market);
  await risk.getByRole('link', { name: ta('nav.businessReviews') }).click();
  await risk.getByRole('link', { name: legalName }).click();
  await risk.getByTestId('business-approve').getByRole('button').click();
  await expect(risk.getByTestId('business-status')).toHaveText(
    ta('businessReviews.status.APPROVED'),
  );
  await risk.context().close();
  return seller;
}

/** Aboneliği etkin mağaza ve kargolu bir ürünü: satıcının sayfası ve ürünün adresi. */
export async function storeWithProduct(
  browser: Browser,
  name: string,
  title: string,
  market: 'TR' | 'BG' = 'TR',
): Promise<{ owner: Page; url: string }> {
  const t = messages(LOCALE[market]);
  const company = market === 'TR' ? `E2E ${name} Ltd. Şti.` : `E2E ${name} ООД`;
  const owner = await businessSeller(browser, company, market);
  await accountNav(owner, LOCALE[market], 'store').click();
  await owner.getByLabel(t('store.form.name'), { exact: true }).fill(name);
  await owner.getByTestId('store-save').click();
  await expect(owner.getByText(t('store.saved'))).toBeVisible();
  await owner.getByTestId('store-choice-retail-1').check();
  await owner.getByTestId('store-method-CARD').check();
  await owner.getByTestId('store-buy').click();
  await owner.getByTestId('dev-pay-success').click();
  await expect(owner.getByTestId('store-result')).toHaveText(t('store.result.PAID'));
  const url = await publishFashion(owner, title, ['SHIPPING'], market);
  return { owner, url };
}
