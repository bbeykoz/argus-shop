import { PlaceMatcher, type MatchablePlace } from './place-matcher.js';

const place = (
  id: string,
  name: string,
  parentId: string | null = null,
  nameLatin = name,
): MatchablePlace => ({
  id,
  parentId,
  level: parentId === null ? 1 : parentId.includes('/') ? 3 : 2,
  name,
  nameLatin,
});

const matcher = new PlaceMatcher([
  place('ist', 'İstanbul'),
  place('ist/kad', 'Kadıköy', 'ist'),
  place('ist/mer', 'Merkez', 'ist'),
  place('riz', 'Rize'),
  place('riz/paz', 'Pazar', 'riz'),
  place('riz/mer', 'Merkez', 'riz'),
  place('sfo', 'София', null, 'Sofia'),
  place('sof', 'София (столица)', null, 'Sofia (stolitsa)'),
  place('sof/st', 'Столична', 'sof', 'Stolichna'),
  place('sof/st/c', 'София', 'sof/st', 'Sofia'),
  place('var', 'Варна', null, 'Varna'),
  place('var/v', 'Варна', 'var', 'Varna'),
  place('szr', 'Стара Загора', null, 'Stara Zagora'),
  place('vtr', 'Велико Търново', null, 'Veliko Tarnovo'),
]);

describe('PlaceMatcher', () => {
  it('il tek başına süzgeç olur; kalan metin aranır', () => {
    expect(matcher.match('istanbul 2+1 kiralık')).toEqual({ placeId: 'ist', rest: '2+1 kiralık' });
    expect(matcher.match('İSTANBUL')).toEqual({ placeId: 'ist', rest: '' });
  });

  it('ilçe üstüyle birlikte yazılırsa en derin birim seçilir (sıra önemsiz)', () => {
    expect(matcher.match('İstanbul Kadıköy 2+1 kiralık')).toEqual({
      placeId: 'ist/kad',
      rest: '2+1 kiralık',
    });
    expect(matcher.match('kadikoy daire istanbul')).toEqual({ placeId: 'ist/kad', rest: 'daire' });
    expect(matcher.match('rize merkez')).toEqual({ placeId: 'riz/mer', rest: '' });
  });

  it('tek başına ilçe adı metin olarak kalır', () => {
    expect(matcher.match('pazar tezgahı')).toBeNull();
    expect(matcher.match('kadıköy')).toBeNull();
  });

  it('ilişkisiz iki yer süzgeç vermez', () => {
    expect(matcher.match('istanbul rize')).toBeNull();
    expect(matcher.match('istanbul pazar')).toBeNull();
  });

  it('Kiril ve Latin yazım, çok kelimeli adlar', () => {
    expect(matcher.match('Stara Zagora apartament')).toEqual({
      placeId: 'szr',
      rest: 'apartament',
    });
    expect(matcher.match('стара загора')).toEqual({ placeId: 'szr', rest: '' });
    expect(matcher.match('veliko tarnovo')).toEqual({ placeId: 'vtr', rest: '' });
  });

  it('aynı adlı şehir ilin içindeyse il; başka ildeyse belirsiz', () => {
    expect(matcher.match('varna kola')).toEqual({ placeId: 'var', rest: 'kola' });
    expect(matcher.match('варна варна')).toEqual({ placeId: 'var/v', rest: '' });
    expect(matcher.match('sofia telefon')).toBeNull();
    // Община da alt birim: üstü yazılmadıkça süzgeç olmaz.
    expect(matcher.match('stolichna sofia')).toBeNull();
  });

  it('yer adı yoksa null', () => {
    expect(matcher.match('iphone 14')).toBeNull();
    expect(matcher.match('')).toBeNull();
  });
});
