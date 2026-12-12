import { describe, expect, it } from 'vitest';
import { actAsCookie, actAsCookieName, validActAs } from './act-as-cookie';

const OWNER = 'tr_0193a5b2-7c1e-7f00-8a00-000000000001';

describe('act-as cookie', () => {
  it('güvenli bağlantıda __Host- önekli, httpOnly ve 30 günlük', () => {
    expect(actAsCookieName(true)).toBe('__Host-argus_act_as');
    expect(actAsCookieName(false)).toBe('argus_act_as');
    const cookie = actAsCookie(true, OWNER);
    expect(cookie.value).toBe(OWNER);
    expect(cookie.options).toMatchObject({ httpOnly: true, secure: true, path: '/' });
    expect(cookie.options.maxAge).toBe(2_592_000);
  });

  it('bitirmek çerezi siler; biçimsiz değer kullanılmaz', () => {
    expect(actAsCookie(false, null)).toMatchObject({ value: '', options: { maxAge: 0 } });
    expect(validActAs(OWNER)).toBe(OWNER);
    expect(validActAs(undefined)).toBeUndefined();
    expect(validActAs('tr_x')).toBeUndefined();
  });
});
