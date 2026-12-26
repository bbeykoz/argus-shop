import { describe, expect, it } from 'vitest';
import { askState, isQuestionId, questionCursor } from './questions';

const ID = 'tr_0193a5b2-7c1e-7f00-8a00-000000000001';

describe('soru kimliği', () => {
  it('yalnızca herkese açık kimlik biçimi', () => {
    expect(isQuestionId(ID)).toBe(true);
    expect(isQuestionId('../me')).toBe(false);
    expect(isQuestionId(undefined)).toBe(false);
    expect(questionCursor(ID)).toBe(ID);
    expect(questionCursor([ID])).toBeUndefined();
  });
});

describe('askState', () => {
  const visitor = {
    signedIn: true,
    sameMarket: true,
    isOwner: false,
    active: true,
    blocked: false,
  };

  it('aynı marketin hesabı sorar, giriş yapmayan girişe gider', () => {
    expect(askState(visitor)).toBe('ask');
    expect(askState({ ...visitor, signedIn: false })).toBe('login');
    expect(askState({ ...visitor, sameMarket: false })).toBe('otherMarket');
  });

  it('kendi ilanı, yayında olmayan ilan ve yaptırımlı hesap kapalı', () => {
    expect(askState({ ...visitor, isOwner: true })).toBe('closed');
    expect(askState({ ...visitor, active: false, signedIn: false })).toBe('closed');
    expect(askState({ ...visitor, blocked: true })).toBe('closed');
  });
});
