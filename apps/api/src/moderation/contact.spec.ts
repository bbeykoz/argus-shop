import { describe, expect, it } from 'vitest';
import { findContacts, validIban } from './contact.js';

const kinds = (text: string) => [...new Set(findContacts(text).map((h) => h.kind))];
const values = (text: string, kind: string) =>
  findContacts(text)
    .filter((h) => h.kind === kind)
    .map((h) => h.value);

describe('telefon', () => {
  it.each([
    ['0532 123 45 67', '05321234567'],
    ['05321234567', '05321234567'],
    ['(0532) 123-45-67', '05321234567'],
    ['+90 532 123 45 67', '905321234567'],
    ['0090 532 123 4567', '00905321234567'],
    ['532 123 45 67', '5321234567'],
    ['0 5 3 2 1 2 3 4 5 6 7', '05321234567'],
    ['O532 123 45 67', '05321234567'],
    ['0212 555 44 33', '02125554433'],
    ['0850 222 11 00', '08502221100'],
    ['+359 888 123 456', '359888123456'],
    ['0888 123 456', '0888123456'],
    ['0899/123-456', '0899123456'],
    ['888 12 34 56', '888123456'],
    ['02 987 65 43', '029876543'],
    ['+49 151 2345 6789', '4915123456789'],
  ])('%s', (text, digits) => {
    expect(values(`Ara: ${text} akşam`, 'phone')).toContain(digits);
  });

  it('iki numarayı ayrı bulur', () => {
    const found = values('0532 123 45 67 0533 765 43 21', 'phone');
    expect(found).toEqual(expect.arrayContaining(['05321234567', '05337654321']));
  });

  it.each([
    '1.250.000 TL, 2015 model, 150.000 km',
    'Bedenler: 36 38 40 42 44',
    'Garanti 05.12.2024 - 01.01.2026 arası',
    'IMEI 356938035643809',
    'Seri no 1505321234567',
    'Fiyat 3500, pazarlık 3000',
    '1600 cc motor, 2 adet 4x4',
    'Yıllar 2015 - 2018 - 2020',
  ])('telefon değil: %s', (text) => {
    expect(kinds(text)).not.toContain('phone');
  });
});

describe('IBAN', () => {
  const tr = 'TR330006100519786457841326';
  const bg = 'BG80BNBG96611020345678';

  it('geçerli denetim basamağı', () => {
    expect(validIban(tr)).toBe(true);
    expect(validIban(bg)).toBe(true);
    expect(validIban('TR330006100519786457841327')).toBe(false);
    expect(validIban('tr33')).toBe(false);
  });

  it.each([
    [`IBAN: TR33 0006 1005 1978 6457 8413 26 acil`, tr],
    ['tr330006100519786457841326', tr],
    ['BG80 BNBG 9661 1020 3456 78', bg],
  ])('%s', (text, iban) => {
    expect(values(text, 'iban')).toEqual([iban]);
    // IBAN'ın rakamları telefon sayılmaz.
    expect(kinds(text)).toEqual(['iban']);
  });

  it('"iban" kelimesi ve uzun rakam dizisi: denetim basamağı yanlış olsa da', () => {
    expect(kinds('iban 0006 1005 1978 6457 8413')).toContain('iban');
  });

  it('bilinmeyen ülke veya hatalı denetim: IBAN değil', () => {
    expect(kinds('Ürün kodu SM12 3456 7890 1234 5678 90')).toEqual([]);
    expect(kinds('TR33 0006 1005 1978 6457 8413 27')).not.toContain('iban');
  });
});

describe('e-posta, bağlantı, kullanıcı adı', () => {
  it.each([
    ['yaz: ali.veli@gmail.com', 'email'],
    ['ali (at) gmail (dot) com', 'email'],
    ['ali et gmail nokta com', 'email'],
    ['ivan маймунка abv точка bg', 'email'],
    ['https://ornek.com/ilan', 'link'],
    ['www.ornek-site.com.tr', 'link'],
    ['bakın: ucuzsatis.com.tr', 'link'],
    ['wa.me/905321234567', 'link'],
    ['t.me/argus', 'link'],
    ['site(dot)com', 'link'],
    ['insta: argus_shop', 'social'],
    ['телеграм: ivan_88', 'social'],
    ['@argus_magaza takip edin', 'social'],
  ])('%s → %s', (text, kind) => {
    expect(kinds(text)).toContain(kind);
  });

  it('e-postanın içindeki ad kullanıcı adı veya telefon sayılmaz', () => {
    expect(kinds('mail: x0532123456@abc.com')).toEqual(['email']);
  });

  it.each([
    'Motor 1600.cc, 2.0 dizel',
    'node.js ve vue.js bilen geliştirici',
    'Takas: at, eşek, keçi',
    'Ürün temiz. Com port çalışıyor',
    'Whatsapp yok, mesajla yazın',
  ])('iletişim değil: %s', (text) => {
    expect(kinds(text)).toEqual([]);
  });
});
