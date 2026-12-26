import { describe, expect, it, vi } from 'vitest';
import { createMorphStore, morphName, type MorphClick } from './morph-store';

const click = (over: Partial<MorphClick> = {}): MorphClick => ({
  button: 0,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  defaultPrevented: false,
  ...over,
});

describe('morph store', () => {
  it('names only the clicked source', () => {
    const store = createMorphStore(() => false);
    const first = {};
    const second = {};
    store.click(click(), first);
    expect(store.isActive(first)).toBe(true);
    expect(store.isActive(second)).toBe(false);
  });

  it('releases the first source when another one is clicked', () => {
    const store = createMorphStore(() => false);
    const first = {};
    const second = {};
    store.click(click(), first);
    store.click(click(), second);
    expect(store.isActive(first)).toBe(false);
    expect(store.isActive(second)).toBe(true);
  });

  it.each([
    ['middle button', { button: 1 }],
    ['ctrl', { ctrlKey: true }],
    ['command', { metaKey: true }],
    ['shift', { shiftKey: true }],
    ['alt', { altKey: true }],
    ['a handled click', { defaultPrevented: true }],
  ])('names nothing with %s', (_name, over) => {
    const store = createMorphStore(() => false);
    const source = {};
    store.click(click(over), source);
    expect(store.isActive(source)).toBe(false);
  });

  it('names nothing when the visitor asked for less motion', () => {
    const store = createMorphStore(() => true);
    const source = {};
    store.click(click(), source);
    expect(store.isActive(source)).toBe(false);
  });

  it('tells its listeners until they leave', () => {
    const store = createMorphStore(() => false);
    const listener = vi.fn();
    const leave = store.subscribe(listener);
    store.click(click(), {});
    expect(listener).toHaveBeenCalledTimes(1);
    leave();
    store.click(click(), {});
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

it('builds one name per kind and id', () => {
  expect(morphName('listing', '7f1c')).toBe('morph-listing-7f1c');
  expect(morphName('game', 'valorant')).toBe('morph-game-valorant');
});
