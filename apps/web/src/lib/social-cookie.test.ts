import { describe, expect, it } from 'vitest';
import {
  parseSocialState,
  parseSocialTicket,
  socialCookieNames,
  socialStateCookie,
  socialTicketCookie,
  type SocialTicket,
} from './social-cookie';

const TICKET: SocialTicket = {
  ticket: 'tr.abcdefghij',
  step: 'signup',
  provider: 'google',
  email: 'ece@example.com',
  name: 'Ece',
  hasPassword: false,
  next: '/tr/sepet',
};

describe('sosyal giriş çerezleri', () => {
  it('yalnızca sunucunun okuduğu, kısa ömürlü çerez; yazılan geri okunur', () => {
    const state = socialStateCookie(true, { state: 'tr.abcdefghij', next: '/tr/sepet' });
    expect(state.name).toBe('__Host-argus_social');
    expect(state.options).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 600,
    });
    expect(parseSocialState(state.value)).toEqual({ state: 'tr.abcdefghij', next: '/tr/sepet' });

    const ticket = socialTicketCookie(false, TICKET, 900);
    expect(ticket.name).toBe(socialCookieNames(false).ticket);
    expect(ticket.options).toMatchObject({ secure: false, maxAge: 900 });
    expect(parseSocialTicket(ticket.value)).toEqual(TICKET);
  });

  it('silme ve bozuk değer', () => {
    expect(socialStateCookie(false, null)).toMatchObject({ value: '', options: { maxAge: 0 } });
    expect(socialTicketCookie(false, null)).toMatchObject({ value: '', options: { maxAge: 0 } });
    expect(parseSocialState(undefined)).toBeUndefined();
    expect(parseSocialState('{')).toBeUndefined();
    expect(parseSocialState('{"state":"x"}')).toBeUndefined();
    expect(parseSocialTicket(JSON.stringify({ ...TICKET, provider: 'baska' }))).toBeUndefined();
  });
});
