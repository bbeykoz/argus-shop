import { MESSAGE_WARNINGS, type MessageWarning } from '@argus/config';
import { findContacts } from '../moderation/contact.js';

/**
 * İleti dolandırıcılık taraması (Faz 4b, ADR-0025). Platform dışına yönlendiren bulgular uyarı
 * bandı çıkarır; ileti engellenmez. İletişim bilgisi tespiti ilanlarla ortaktır
 * (`moderation/contact.ts`: TR ve BG telefon, IBAN, e-posta, bağlantı, kullanıcı adı).
 *
 * Bağlantılar üç gruba ayrılır:
 * - platform alan adı (`MARKET_HOSTS`): yok sayılır;
 * - mesajlaşma uygulaması (wa.me, t.me...): `messenger`;
 * - ödeme sayfası görünümlü veya platform adını taklit eden alan adı, ya da ödeme sözcüğüyle
 *   birlikte paylaşılan herhangi bir bağlantı: `paymentLink`.
 * Diğer bağlantılar uyarı bandı çıkarmaz; arayüz onları ara sayfayla açar.
 */

const MESSENGER_HOSTS = [
  'wa.me',
  'whatsapp.com',
  't.me',
  'telegram.me',
  'telegram.org',
  'telegram.dog',
  'viber.com',
  'viber.click',
  'signal.me',
] as const;

/** Ödeme sayfası taklidinde sık görülen alan adı parçaları (katlanmış, aksansız). */
const PAYMENT_HOST_PARTS = [
  'pay',
  'odeme',
  'guvenli',
  'secure',
  'checkout',
  'iyzico',
  'papara',
  'sipay',
  'stripe',
  'mangopay',
  'epay',
  'escrow',
  'plashtane',
] as const;

/** "WhatsApp'tan yaz", "пиши ми във вайбър": uygulama adı geçmesi yeter. */
const MESSENGER_WORDS =
  /(?<!\p{L})(?:whats\s?app|watsapp?|vatsapp?|telegram|viber|вайбър|вайбер|вацап|уатсап|телеграм)/u;
/** Uygulama etiketli kullanıcı adı veya numara ("whatsapp: 0532..."). */
const MESSENGER_LABEL = /^(?:whatsapp|wp|telegram|tg|viber|телеграм|вайбър)/;

/** Bağlantıyla birlikte geçince ödeme yönlendirmesi sayılan sözcükler (tr, en, bg). */
const PAYMENT_WORDS = new RegExp(
  [
    String.raw`(?<!\p{L})[öo]de(?:m\p{L}*|y\p{L}*)?(?!\p{L})`,
    String.raw`(?<!\p{L})g[üu]venl\p{L}*`,
    String.raw`(?<!\p{L})(?:pay|payment|paypal|checkout|secure|escrow)(?!\p{L})`,
    String.raw`(?<!\p{L})(?:плащ\p{L}*|плат(?:и|ете|я|иш)(?!\p{L}))`,
    String.raw`(?<!\p{L})наложен`,
  ].join('|'),
  'u',
);

export interface FraudScanOptions {
  /** Platformun alan adları (`MARKET_HOSTS` anahtarları); alt alan adları da platformdur. */
  readonly platformHosts: readonly string[];
}

export function scanMessage(text: string, options: FraudScanOptions): MessageWarning[] {
  const lower = text.normalize('NFKC').toLowerCase();
  const brands = brandLabels(options.platformHosts);
  const paymentContext = PAYMENT_WORDS.test(lower);
  const found = new Set<MessageWarning>();
  for (const hit of findContacts(text)) {
    switch (hit.kind) {
      case 'link': {
        const kind = classifyLink(hit.value, options.platformHosts, brands, paymentContext);
        if (kind) found.add(kind);
        break;
      }
      case 'social':
        found.add(MESSENGER_LABEL.test(hit.value) ? 'messenger' : 'social');
        break;
      default:
        found.add(hit.kind);
    }
  }
  if (MESSENGER_WORDS.test(lower)) found.add('messenger');
  return MESSAGE_WARNINGS.filter((w) => found.has(w));
}

/** Bağlantının alan adı (şema, yol, port ve kullanıcı bilgisi atılır). */
export function linkHost(link: string): string {
  return link
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .split(/[/?#]/)[0]!
    .replace(/^.*@/, '')
    .replace(/:\d+$/, '')
    .replace(/\.$/, '');
}

export function isPlatformHost(host: string, platformHosts: readonly string[]): boolean {
  return platformHosts.some((p) => host === p || host.endsWith(`.${p}`));
}

function classifyLink(
  link: string,
  platformHosts: readonly string[],
  brands: readonly string[],
  paymentContext: boolean,
): MessageWarning | null {
  const host = linkHost(link);
  if (isPlatformHost(host, platformHosts)) return null;
  if (MESSENGER_HOSTS.some((m) => host === m || host.endsWith(`.${m}`))) return 'messenger';
  const folded = fold(host);
  if (PAYMENT_HOST_PARTS.some((part) => folded.includes(part))) return 'paymentLink';
  // "argus-odeme.com", "argus.com.tr.xyz": platform adını taşıyan yabancı alan adı.
  if (brands.some((brand) => folded.includes(brand))) return 'paymentLink';
  return paymentContext ? 'paymentLink' : null;
}

/** Platform alan adlarındaki ayırt edici etiketler ("argus.com.tr" → "argus"). */
function brandLabels(platformHosts: readonly string[]): string[] {
  const generic = new Set(['www', 'com', 'net', 'org', 'localhost', 'tr', 'bg', 'en', 'app']);
  const labels = new Set<string>();
  for (const host of platformHosts) {
    for (const label of host.split('.')) {
      if (label.length >= 4 && !generic.has(label)) labels.add(fold(label));
    }
  }
  return [...labels];
}

function fold(value: string): string {
  return value
    .replace(/ı/g, 'i')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9.]/g, '');
}
