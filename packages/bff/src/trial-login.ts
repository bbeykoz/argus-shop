const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

/**
 * Deneme sunucusunun kısa giriş adı (ADR-0109). `TRIAL_LOGIN_DOMAIN` boşsa kapalıdır; geçersiz
 * değer açılışı durdurur.
 */
export function parseTrialDomain(value: string | undefined): string | null {
  const domain = value?.trim().toLowerCase() ?? '';
  if (domain === '') return null;
  if (!DOMAIN.test(domain)) throw new Error(`Geçersiz TRIAL_LOGIN_DOMAIN: ${domain}`);
  return domain;
}

/** Deneme açıkken `deneme` yazan kişi `deneme@<alan adı>` hesabıyla girer. */
export function loginEmail(value: string, trialDomain: string | null): string {
  return trialDomain && value !== '' && !value.includes('@') ? `${value}@${trialDomain}` : value;
}
