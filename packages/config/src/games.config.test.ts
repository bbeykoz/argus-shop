import { describe, expect, it } from 'vitest';
import { GAME_GENRES, gameArt } from './games.config.js';

describe('gameArt (giydirme e1)', () => {
  it('oyunun sahnesi türünden gelir', () => {
    expect(gameArt('valorant').genre).toBe('shooter');
    expect(gameArt('metin2-pvp').genre).toBe('mmo');
    expect(gameArt('league-of-legends').genre).toBe('moba');
    expect(gameArt('forza-horizon-6').genre).toBe('racing');
    expect(gameArt('fc-27').genre).toBe('sports');
    expect(gameArt('minecraft').genre).toBe('sandbox');
    expect(gameArt('instagram').genre).toBe('social');
    expect(gameArt('netflix').genre).toBe('streaming');
    expect(gameArt('steam').genre).toBe('wallet');
    expect(gameArt('chatgpt').genre).toBe('software');
  });

  it('aynı değer her zaman aynı sahne ve rengi alır', () => {
    expect(gameArt('metin2')).toEqual(gameArt('metin2'));
    expect(gameArt('panelden-eklenen-oyun')).toEqual(gameArt('panelden-eklenen-oyun'));
  });

  it('listede olmayan oyun diğer sahnesiyle, kendi değerinden bir renk alır', () => {
    const one = gameArt('panelden-eklenen-oyun');
    const two = gameArt('baska-bir-oyun');
    expect(one.genre).toBe('other');
    expect(one.hue).not.toBe(two.hue);
    // Nesne üyeleri oyun sayılmaz.
    expect(gameArt('constructor').genre).toBe('other');
  });

  it('renk 0–359 arasında tam sayı; sunucu oyununun sahnesini alır', () => {
    for (const value of ['valorant', 'x', '', 'metin2-pvp-ahir2']) {
      const { hue, genre } = gameArt(value);
      expect(Number.isInteger(hue) && hue >= 0 && hue < 360, value).toBe(true);
      expect(GAME_GENRES).toContain(genre);
    }
    expect(gameArt('metin2-pvp-ahir2').genre).toBe('mmo');
  });
});
