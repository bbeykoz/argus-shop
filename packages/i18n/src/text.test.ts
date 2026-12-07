import { describe, expect, it } from 'vitest';
import { foldForComparison, sameName, transliterateBg } from './text.js';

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
