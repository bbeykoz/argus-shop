import { GAME_GENRES } from '@argus/config';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const svg = readFileSync(new URL('./scenes.svg', import.meta.url), 'utf8');

describe('scenes.svg (giydirme e1)', () => {
  it('her türün sahnesi var', () => {
    const ids = [...svg.matchAll(/<symbol id="([^"]+)"/g)].map((match) => match[1]);
    expect(ids.sort()).toEqual([...GAME_GENRES].sort());
  });

  it('XML yorumunda çift tire yok: olsaydı tarayıcı dosyanın tamamını reddederdi', () => {
    const comments = [...svg.matchAll(/<!--([\s\S]*?)-->/g)].map((match) => match[1]!);
    expect(comments.filter((text) => text.includes('--'))).toEqual([]);
  });
});
