import { describe, expect, it } from 'vitest';
import {
  agreed,
  boardCookieName,
  boardCookieValue,
  initial,
  isBoardToken,
  parseBoardCookie,
  votesFor,
  type BoardVoter,
} from './boards';

const voter = (id: string, votes: BoardVoter['votes']): BoardVoter => ({ id, name: id, votes });

describe('birlikte seçelim', () => {
  it('herkes aynı ilanı beğenince anlaşma var', () => {
    const love = [{ listingId: 'a', choice: 'LOVE' as const }];
    const one = voter('v1', love);
    expect(agreed({ leader: 'a', voters: [one, voter('v2', love)] })).toBe(true);
    expect(agreed({ leader: 'a', voters: [one] })).toBe(false);
    expect(agreed({ leader: 'a', voters: [one, voter('v2', [])] })).toBe(false);
    expect(agreed({ leader: null, voters: [one, one] })).toBe(false);
  });

  it('ilanın oyları seçimleriyle', () => {
    const voters = [voter('v1', [{ listingId: 'a', choice: 'NO' }]), voter('v2', [])];
    expect(votesFor(voters, 'a')).toEqual([{ id: 'v1', name: 'v1', choice: 'NO' }]);
    expect(votesFor(voters, 'b')).toEqual([]);
  });

  it('baş harf dile göre büyür', () => {
    expect(initial('ismail', 'tr')).toBe('İ');
    expect(initial('ismail', 'en')).toBe('I');
    expect(initial('мария', 'bg')).toBe('М');
    expect(initial(' ', 'tr')).toBe('?');
  });

  it('oy verenin çerezi yalnızca tam biçimde okunur', () => {
    const identity = { id: '0193a000-0000-7000-8000-000000000001', secret: 'a'.repeat(22) };
    expect(parseBoardCookie(boardCookieValue(identity))).toEqual(identity);
    expect(parseBoardCookie('x.y')).toBeNull();
    expect(parseBoardCookie(undefined)).toBeNull();
    expect(boardCookieName('abc', true)).toBe('__Host-argus_board_abc');
    expect(boardCookieName('abc', false)).toBe('argus_board_abc');
    expect(isBoardToken('abcdefghijklmnop')).toBe(true);
    expect(isBoardToken('../../etc')).toBe(false);
  });
});
