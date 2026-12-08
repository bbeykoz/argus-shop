import { describe, expect, it } from 'vitest';
import { isPlatformHost, linkHost, scanMessage } from './fraud-scanner.js';

const platformHosts = ['argus.com.tr', 'argus.bg', 'tr.localhost'];
const scan = (text: string) => scanMessage(text, { platformHosts });

describe('scanMessage', () => {
  it.each([
    ['IBAN: TR33 0006 1005 1978 6457 8413 26', ['iban']],
    ['BG80 BNBG 9661 1020 3456 78 hesabıma at', ['iban']],
    ['Numaram 0532 123 45 67', ['phone']],
    ['Обадете се на +359 888 123 456', ['phone']],
    ['ali.veli@gmail.com adresine yaz', ['email']],
    ['insta: ali.satici', ['social']],
    ['WhatsApp: 05321234567', ['phone', 'messenger']],
    ['WhatsApptan yazar mısın?', ['messenger']],
    ['пиши ми във вайбър', ['messenger']],
    ['https://wa.me/905321234567', ['messenger']],
    ['t.me/satici_ali', ['messenger']],
  ])('%s', (text, expected) => {
    expect(scan(text)).toEqual(expected);
  });

  it('ödeme sayfası görünümlü veya platformu taklit eden alan adı ödeme bağlantısıdır', () => {
    expect(scan('Şuradan öde: https://guvenli-odeme-merkezi.com/x1')).toEqual(['paymentLink']);
    expect(scan('argus-destek.com/siparis/123')).toEqual(['paymentLink']);
    expect(scan('http://argus.com.tr.xyz/pay')).toEqual(['paymentLink']);
    expect(scan('www.paytr-sanal.net linkinden')).toEqual(['paymentLink']);
  });

  it('ödeme sözcüğüyle paylaşılan sıradan bağlantı da ödeme bağlantısıdır', () => {
    expect(scan('Ödemeyi bu linkten yap: bit.ly/3xYz')).toEqual(['paymentLink']);
    expect(scan('Платете тук: https://example.com/p')).toEqual(['paymentLink']);
    expect(scan('Pay here https://example.com/p')).toEqual(['paymentLink']);
  });

  it('platform bağlantısı ve ödemesiz dış bağlantı uyarı çıkarmaz', () => {
    expect(scan('İlan: https://argus.com.tr/tr/listing/abc ödeme Güvenli Öde ile')).toEqual([]);
    expect(scan('https://www.argus.bg/bg/listing/x')).toEqual([]);
    expect(scan('Videosu burada: https://youtube.com/watch?v=1')).toEqual([]);
  });

  it('olağan pazarlık metni uyarı çıkarmaz', () => {
    expect(scan('Merhaba, 1.250.000 TL son fiyat mı? 2015 model, 150.000 km.')).toEqual([]);
    expect(scan('Ödevim için lazım, kargoyla gönderir misiniz?')).toEqual([]);
    expect(scan('Bisiklet paylaşımlı kullanıldı mı?')).toEqual([]);
    expect(scan('Здравейте, платформата ми харесва, колко струва?')).toEqual([]);
  });
});

describe('linkHost ve isPlatformHost', () => {
  it('şema, yol, port ve kullanıcı bilgisini atar', () => {
    expect(linkHost('https://user@pay.example.com:8443/a?b#c')).toBe('pay.example.com');
    expect(linkHost('www.argus.bg/x')).toBe('www.argus.bg');
  });

  it('alt alan adı platformdur, benzer alan adı değildir', () => {
    expect(isPlatformHost('www.argus.bg', platformHosts)).toBe(true);
    expect(isPlatformHost('argus.bg', platformHosts)).toBe(true);
    expect(isPlatformHost('fakeargus.bg', platformHosts)).toBe(false);
  });
});
