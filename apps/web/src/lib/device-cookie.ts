/**
 * Rastgele cihaz kimliği (Faz 7d, ADR-0047): tarayıcıya ilk ziyarette yazılan birinci taraf
 * çerezi. Parmak izi değildir; yalnızca dolandırıcılık skorunda (aynı cihazdan çok hesap)
 * kullanılır ve API'de özetlenerek saklanır. Güvenlik amaçlı zorunlu çerezdir.
 */
const MAX_AGE_SECONDS = 2 * 365 * 24 * 60 * 60;
const DEVICE_ID = /^[A-Za-z0-9_-]{16,64}$/;

export function deviceCookieName(secure: boolean): string {
  return secure ? '__Host-argus_device' : 'argus_device';
}

/** Çerezdeki değer geçerliyse döner (API aynı biçimi bekler). */
export function validDeviceId(value: string | undefined): string | undefined {
  return value && DEVICE_ID.test(value) ? value : undefined;
}

export function newDeviceCookie(secure: boolean, id: string = crypto.randomUUID()) {
  return {
    name: deviceCookieName(secure),
    value: id,
    options: {
      httpOnly: true,
      secure,
      sameSite: 'lax' as const,
      path: '/',
      maxAge: MAX_AGE_SECONDS,
    },
  };
}
