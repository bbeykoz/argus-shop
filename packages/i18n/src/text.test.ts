import { describe, expect, it } from 'vitest';
import {
  foldForComparison,
  matchesGame,
  matchesName,
  matchesWords,
  sameName,
  slugify,
  transliterateBg,
} from './text.js';

describe('transliterateBg', () => {
  it('resmî kurallarla Latin harfe çevirir', () => {
    expect(transliterateBg('София, Пловдив')).toBe('Sofia, Plovdiv');
    expect(transliterateBg('автомобили')).toBe('avtomobili');
    expect(transliterateBg('Щастлива Жана')).toBe('Shtastliva Zhana');
    expect(transliterateBg('ЖИВКОВ')).toBe('ZHIVKOV');
    expect(transliterateBg('диякон и биология')).toBe('diyakon i biologia');
    expect(transliterateBg('Argus 2026')).toBe('Argus 2026');
  });
});

describe('ad karşılaştırması', () => {
  it('Türkçe karakter, büyük/küçük harf, sıra ve boşluk farkını yok sayar', () => {
    expect(foldForComparison('  Ayşe  Gül-Çağlayan ')).toBe('AYSE GUL CAGLAYAN');
    expect(sameName('Ayşe Yılmaz', 'AYSE YILMAZ')).toBe(true);
    expect(sameName('İsmail Işık', 'ISMAIL ISIK')).toBe(true);
    expect(sameName('Yılmaz Ayşe', 'Ayşe Yılmaz')).toBe(true);
    expect(sameName('Иван Петров', 'IVAN PETROV')).toBe(true);
  });

  it('farklı veya eksik adları reddeder', () => {
    expect(sameName('Ayşe Yılmaz', 'AYSE YILMAZ DEMIR')).toBe(false);
    expect(sameName('Ayşe Yılmaz', 'AYSE')).toBe(false);
    expect(sameName('', '')).toBe(false);
  });
});

describe('slugify', () => {
  it('Türkçe, Bulgarca ve İngilizce', () => {
    expect(slugify('Çocuk Giyim & Ayakkabı')).toBe('cocuk-giyim-ayakkabi');
    expect(slugify('İş Makineleri')).toBe('is-makineleri');
    expect(slugify('Автомобили и джипове')).toBe('avtomobili-i-dzhipove');
    expect(slugify('Недвижими имоти')).toBe('nedvizhimi-imoti');
    expect(slugify('  Gift Cards!! ')).toBe('gift-cards');
  });

  it('boş sonuç ve uzunluk sınırı', () => {
    expect(slugify('—')).toBe('');
    expect(slugify('a'.repeat(50) + ' ' + 'b'.repeat(50), 52)).toBe(`${'a'.repeat(50)}-b`);
    expect(slugify('abc def', 4)).toBe('abc');
  });

  it('listede arama: kelime başından, harf ve alfabe farkı olmadan', () => {
    expect(matchesName(['Land Rover'], 'ROVER')).toBe(true);
    expect(matchesName(['Land Rover'], 'over')).toBe(false);
    expect(matchesName(['Lada', 'VAZ'], 'ваз')).toBe(true);
    expect(matchesName(['Citroën'], '')).toBe(true);
    // Harf içermeyen metin süzmez.
    expect(matchesName(['Citroën'], ' - ')).toBe(true);
  });

  it('kelimelerle arama: sıra önemsiz, her kelime bulunmalı', () => {
    expect(matchesWords('Siyah deri bot 42', 'bot SİYAH')).toBe(true);
    expect(matchesWords('Черни обувки', 'obuvki')).toBe(true);
    expect(matchesWords('Siyah deri bot', 'bot beyaz')).toBe(false);
    expect(matchesWords('Siyah deri bot', ' ')).toBe(true);
  });
});

describe('matchesGame', () => {
  const lol = { value: 'league-of-legends', name: 'League of Legends' };
  it('ad, değer ve baş harflerle; boşluk, alfabe ve büyük harf farkı önemsiz', () => {
    expect(matchesGame(lol, '')).toBe(true);
    expect(matchesGame(lol, 'legends')).toBe(true);
    expect(matchesGame(lol, 'LOL')).toBe(true);
    expect(matchesGame({ value: 'cs2', name: 'Counter-Strike 2' }, 'cs 2')).toBe(true);
    expect(matchesGame({ value: 'cs2', name: 'Counter-Strike 2' }, 'counterstrike')).toBe(true);
    expect(matchesGame({ value: 'valorant', name: 'Valorant' }, 'валорант')).toBe(true);
    expect(matchesGame({ value: 'pubg-mobile', name: 'PUBG Mobile' }, 'pubgm')).toBe(true);
    expect(matchesGame(lol, 'valo')).toBe(false);
    // Harf ya da rakam içermeyen yazı hiçbir şeyi süzmez.
    expect(matchesGame(lol, '!!')).toBe(true);
  });
  it('tek harf baş harflere değil ada bakar', () => {
    expect(matchesGame({ value: 'rust', name: 'Rust' }, 'l')).toBe(false);
  });
});
