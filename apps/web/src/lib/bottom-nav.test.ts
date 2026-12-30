import { describe, expect, it } from 'vitest';
import { activeBottomNav } from './bottom-nav';

describe('activeBottomNav', () => {
  it.each([
    ['/', 'home'],
    ['/explore/[world]', 'home'],
    ['/search', 'search'],
    ['/post-listing/[id]', 'post'],
    ['/messages/[id]', 'messages'],
    ['/account/orders', 'account'],
    ['/login', 'account'],
    ['/listing/[slug]', null],
    ['/searching', null],
  ])('%s: %s', (pathname, item) => {
    expect(activeBottomNav(pathname)).toBe(item);
  });
});
