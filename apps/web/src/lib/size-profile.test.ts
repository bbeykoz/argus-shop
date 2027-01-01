import { describe, expect, it } from 'vitest';
import { parseSizes, sameSizes, sizeCookie, sizesInCookies, withSize } from './size-profile';

describe('beden profili', () => {
  it('çereze yazılan geri okunur; tablo sırasıyla', () => {
    const profile = { womenClothing: ['l', 'm'], menShoes: ['43'] };
    const cookie = sizeCookie(profile);
    expect(cookie).toContain('argus_sizes=womenClothing:l.m|menShoes:43;');
    expect(sizesInCookies(`a=1; ${cookie}`)).toEqual({
      womenClothing: ['m', 'l'],
      menShoes: ['43'],
    });
  });

  it('tanınmayan grup ve beden atılır; boş profil çerezi siler', () => {
    expect(parseSizes('womenClothing:m.9xl|hats:58|x')).toEqual({ womenClothing: ['m'] });
    expect(parseSizes(undefined)).toEqual({});
    expect(sizesInCookies('a=1')).toEqual({});
    expect(sizeCookie({ womenClothing: [] })).toContain('Max-Age=0');
  });

  it('beden eklenir, öbürleri kalır', () => {
    expect(withSize({ menShoes: ['43'] }, 'womenClothing', 'm')).toEqual({
      menShoes: ['43'],
      womenClothing: ['m'],
    });
    expect(withSize({ menShoes: ['43'] }, 'menShoes', '43')).toEqual({ menShoes: ['43'] });
  });

  it('seçili bedenler kişininkiler mi', () => {
    expect(sameSizes(['m', 'l'], ['l', 'm'])).toBe(true);
    expect(sameSizes(['m'], ['l', 'm'])).toBe(false);
    expect(sameSizes(['m', 's'], ['l', 'm'])).toBe(false);
  });
});
