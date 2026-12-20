const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

/**
 * Geçerli tek bir IPv4 veya IPv6 adresi mi. `node:net` kullanılmaz: paket istemci bileşenlerine
 * de girer (tarayıcı paketi).
 */
export function isIpAddress(value: string): boolean {
  if (IPV4.test(value)) return true;
  if (!value.includes(':') || /[^0-9a-fA-F:.]/.test(value)) return false;
  try {
    return new URL(`http://[${value}]/`).hostname.length > 2;
  } catch {
    return false;
  }
}

interface HeaderReader {
  get(name: string): string | null;
}

/**
 * İstemcinin IP adresi. Next, X-Forwarded-For yoksa soket adresini ekler; varsa olduğu gibi
 * bırakır. Bu yüzden başlık yalnızca güvenilen vekil sayısı kadar sağdan okunur: daha soldaki
 * değerler istemcinin uydurabileceği değerlerdir.
 */
export function clientIp(
  headers: HeaderReader,
  trustedHops: number,
  ipHeader: string | null = null,
): string {
  // Kenar vekilin tek IP'lik başlığı (Cloudflare: `cf-connecting-ip`, ADR-0081). Yalnızca köken
  // dışarıya kapalıyken (Cloudflare Tunnel) güvenilir; geçersiz değer yok sayılır.
  if (ipHeader) {
    const edge = headers.get(ipHeader)?.trim();
    if (edge && isIpAddress(edge)) return edge;
  }
  const chain = (headers.get('x-forwarded-for') ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (chain.length === 0) return 'unknown';
  // 0 vekil: Next'in eklediği (veya istemcinin gönderdiği) son değer. Üretimde vekil sayısı
  // ayarlanmalıdır (bkz. ADR-0009).
  const index = chain.length - Math.max(trustedHops, 1);
  return chain[Math.max(index, 0)] ?? 'unknown';
}

/** JWT'nin `exp` değeri (saniye). İmza doğrulanmaz: yalnızca yenileme zamanını seçmek için. */
export function tokenExpiry(token: string | undefined): number | undefined {
  const payload = token?.split('.')[1];
  if (!payload) return undefined;
  try {
    const exp = (
      JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { exp?: unknown }
    ).exp;
    return typeof exp === 'number' ? exp : undefined;
  } catch {
    return undefined;
  }
}

/** Erişim tokenı yoksa veya `marginSeconds` içinde dolacaksa yenilenmeli. */
export function needsRefresh(accessToken: string | undefined, now: number, marginSeconds = 30) {
  const exp = tokenExpiry(accessToken);
  return exp === undefined || exp - marginSeconds <= now / 1000;
}
