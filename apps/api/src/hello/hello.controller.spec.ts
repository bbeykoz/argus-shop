import { HelloController } from './hello.controller.js';

describe('HelloController', () => {
  const controller = new HelloController();

  it('TR marketinde Türkçe yanıt verir', () => {
    expect(controller.hello({ market: 'TR', locale: 'tr' })).toEqual({
      message: 'Merhaba dünya! Türkiye pazarına hoş geldin.',
      market: 'TR',
      locale: 'tr',
      currency: 'TRY',
      timeZone: 'Europe/Istanbul',
    });
  });

  it('BG marketinde Bulgarca yanıt verir, para birimi EUR', () => {
    const body = controller.hello({ market: 'BG', locale: 'bg' });
    expect(body.message).toBe('Здравей, свят! Добре дошъл на пазара България.');
    expect(body.currency).toBe('EUR');
  });

  it('BG marketinde Türkçe arayüz', () => {
    expect(controller.hello({ market: 'BG', locale: 'tr' }).message).toBe(
      'Merhaba dünya! Bulgaristan pazarına hoş geldin.',
    );
  });
});
