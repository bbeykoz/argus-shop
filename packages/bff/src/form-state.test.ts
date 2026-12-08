import { describe, expect, it } from 'vitest';
import { errorState, raw, safeNext, text } from './form-state.js';

describe('errorState', () => {
  it('alan hatalarını çevirir, bilinmeyen kodu varsayılana düşürür, ilk hatayı tutar', () => {
    const state = errorState(
      {
        code: 'common.errors.validation',
        message: 'Geçersiz',
        fields: [
          { field: 'email', code: 'invalid_format' },
          { field: 'email', code: 'too_big' },
          { field: 'password', code: 'weird' },
        ],
      },
      (code) => `v.${code}`,
    );
    expect(state).toEqual({
      status: 'error',
      message: 'Geçersiz',
      fields: { email: 'v.invalid_format', password: 'v.default' },
    });
  });

  it('alan hatası yoksa yalnızca mesaj', () => {
    expect(errorState({ code: 'x', message: 'm' }, () => '')).toEqual({
      status: 'error',
      message: 'm',
    });
  });
});

describe('safeNext', () => {
  it('yalnızca dil önekli site içi yol', () => {
    expect(safeNext('/tr/hesabim', '/tr')).toBe('/tr/hesabim');
    expect(safeNext('/bg', '/x')).toBe('/bg');
    expect(safeNext('//evil.test', '/tr')).toBe('/tr');
    expect(safeNext('https://evil.test', '/tr')).toBe('/tr');
    expect(safeNext('/tr//evil.test', '/tr')).toBe('/tr');
    expect(safeNext('/de/x', '/tr')).toBe('/tr');
    expect(safeNext(undefined, '/tr')).toBe('/tr');
  });
});

describe('text', () => {
  it('kırpar, boşsa undefined', () => {
    const form = new FormData();
    form.set('a', '  x ');
    form.set('b', '   ');
    expect(text(form, 'a')).toBe('x');
    expect(text(form, 'b')).toBeUndefined();
    expect(text(form, 'c')).toBeUndefined();
    expect(raw(form, 'a')).toBe('  x ');
    expect(raw(form, 'c')).toBe('');
  });
});
