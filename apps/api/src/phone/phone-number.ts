import { listMarketConfigs } from '@argus/config';
import { type CountryCode, parsePhoneNumberFromString } from 'libphonenumber-js/max';

/** Kabul edilen numara ülkeleri: market yapılandırmasındaki `phoneRegion` değerleri (TR, BG). */
const ALLOWED_REGIONS: ReadonlySet<string> = new Set(listMarketConfigs().map((c) => c.phoneRegion));

/**
 * Cep telefonu numarasını E.164 biçimine (+905321234567) çevirir. Ülke kodu yazılmamışsa
 * `defaultRegion` kullanılır (ör. TR'de `0532 123 45 67`). Geçersiz, sabit hat veya izinli
 * olmayan ülke numarasında `undefined`.
 */
export function normalizeMobile(raw: string, defaultRegion: string): string | undefined {
  const parsed = parsePhoneNumberFromString(raw.trim(), defaultRegion as CountryCode);
  if (!parsed?.isValid() || !parsed.country || !ALLOWED_REGIONS.has(parsed.country)) {
    return undefined;
  }
  const type = parsed.getType();
  if (type !== 'MOBILE' && type !== 'FIXED_LINE_OR_MOBILE') return undefined;
  return parsed.number;
}
