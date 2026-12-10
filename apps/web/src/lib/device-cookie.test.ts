import { describe, expect, it } from 'vitest';
import { deviceCookieName, newDeviceCookie, validDeviceId } from './device-cookie';

describe('device cookie', () => {
  it('güvenli bağlantıda __Host- önekli, httpOnly ve iki yıllık', () => {
    expect(deviceCookieName(true)).toBe('__Host-argus_device');
    expect(deviceCookieName(false)).toBe('argus_device');
    const cookie = newDeviceCookie(true);
    expect(validDeviceId(cookie.value)).toBe(cookie.value);
    expect(cookie.options).toMatchObject({ httpOnly: true, secure: true, path: '/' });
    expect(cookie.options.maxAge).toBe(63_072_000);
  });

  it('biçimsiz değer kullanılmaz', () => {
    expect(validDeviceId(undefined)).toBeUndefined();
    expect(validDeviceId('kısa')).toBeUndefined();
    expect(validDeviceId('a'.repeat(65))).toBeUndefined();
    expect(validDeviceId('0193a5b2-7c1e-7f00-8a00-000000000001')).toBeDefined();
  });
});
