import { describe, expect, it } from 'vitest';
import { sessionState, SessionUnavailableError } from './session.js';

describe('sessionState', () => {
  it('başarılı yanıt kullanıcıdır', () => {
    expect(sessionState({ ok: true, data: { id: 'u1' } })).toEqual({
      kind: 'user',
      user: { id: 'u1' },
    });
  });

  it('401 ve 403 oturumun bittiğini gösterir', () => {
    for (const status of [401, 403]) {
      expect(sessionState({ ok: false, error: { status } })).toEqual({ kind: 'signed-out' });
    }
  });

  it('429, 503 ve 500 geçicidir: oturum kapatılmaz', () => {
    for (const status of [429, 503, 500]) {
      expect(sessionState({ ok: false, error: { status } })).toEqual({
        kind: 'unavailable',
        status,
      });
    }
    expect(new SessionUnavailableError(429)).toMatchObject({ status: 429 });
  });
});
