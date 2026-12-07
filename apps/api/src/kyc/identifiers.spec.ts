import {
  ageOn,
  isValidBusinessId,
  isValidEik,
  isValidNationalId,
  isValidTckn,
  isValidVkn,
  parseEgn,
} from './identifiers.js';

describe('kimlik numaraları', () => {
  it('TCKN', () => {
    expect(isValidTckn('10000000146')).toBe(true);
    expect(isValidTckn('12345678950')).toBe(true);
    for (const bad of ['10000000145', '00000000146', '1000000014', 'abcdefghijk']) {
      expect(isValidTckn(bad)).toBe(false);
    }
  });

  it('ЕГН ve doğum tarihi (1800, 1900, 2000 yüzyılları)', () => {
    expect(parseEgn('9001151230')?.toISOString()).toBe('1990-01-15T00:00:00.000Z');
    expect(parseEgn('0551201236')?.toISOString()).toBe('2005-11-20T00:00:00.000Z');
    expect(parseEgn('7523169263')?.toISOString()).toBe('1875-03-16T00:00:00.000Z');
    expect(parseEgn('9001151231')).toBeUndefined();
    expect(parseEgn('900115123')).toBeUndefined();
    expect(parseEgn('9013321232')).toBeUndefined();
  });

  it('türe göre seçim', () => {
    expect(isValidNationalId('TCKN', '10000000146')).toBe(true);
    expect(isValidNationalId('EGN', '9001151230')).toBe(true);
    expect(isValidNationalId('EGN', '10000000146')).toBe(false);
  });
});

describe('vergi ve sicil numaraları', () => {
  it('VKN', () => {
    expect(isValidVkn('1234567890')).toBe(true);
    expect(isValidVkn('1234567891')).toBe(false);
    expect(isValidVkn('123456789')).toBe(false);
  });

  it('ЕИК 9 ve 13 hane', () => {
    expect(isValidEik('121775454')).toBe(true);
    expect(isValidEik('1217754540008')).toBe(true);
    expect(isValidEik('121775455')).toBe(false);
    expect(isValidEik('1217754540009')).toBe(false);
    expect(isValidEik('12345')).toBe(false);
  });

  it('türe göre seçim', () => {
    expect(isValidBusinessId('VKN', '1234567890')).toBe(true);
    expect(isValidBusinessId('TCKN', '10000000146')).toBe(true);
    expect(isValidBusinessId('EIK', '1234567890')).toBe(false);
  });
});

describe('ageOn', () => {
  it('doğum günü geçmediyse bir eksik sayar', () => {
    const birth = new Date(Date.UTC(2008, 11, 8));
    expect(ageOn(birth, new Date(Date.UTC(2026, 11, 7)))).toBe(17);
    expect(ageOn(birth, new Date(Date.UTC(2026, 11, 8)))).toBe(18);
    expect(ageOn(birth, new Date(Date.UTC(2027, 0, 1)))).toBe(18);
  });
});
