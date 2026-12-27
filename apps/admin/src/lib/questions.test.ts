import { describe, expect, it } from 'vitest';
import { isQuestionDecision, questionDecisions } from './questions';

describe('soru moderasyonu', () => {
  it('cevap yoksa cevabı kaldırma sunulmaz', () => {
    expect(questionDecisions({ answer: null })).toEqual(['PUBLISH', 'HIDE']);
    expect(questionDecisions({ answer: 'Var.' })).toEqual(['PUBLISH', 'HIDE', 'REMOVE_ANSWER']);
  });

  it('karar yalnızca bilinen değer', () => {
    expect(isQuestionDecision('HIDE')).toBe(true);
    expect(isQuestionDecision('REMOVE_REPLY')).toBe(false);
    expect(isQuestionDecision(null)).toBe(false);
  });
});
