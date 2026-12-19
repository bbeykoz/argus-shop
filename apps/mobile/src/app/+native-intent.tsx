import { env } from '../lib/env';
import { redirectLink } from '../lib/notification-target';

/**
 * Sistemden gelen bağlantı (ADR-0074): site alan adından gelen adres (`/tr/ilan/…`, `/bg/saobshteniya/…`)
 * uygulama ekranına çevrilir; `argus://` yolları olduğu gibi açılır.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  return redirectLink(path, env);
}
