import { escapeHtml, renderEmail } from './templates.js';

describe('renderEmail', () => {
  it('doğrulama e-postasını dilinde, bağlantıyla üretir', () => {
    const mail = renderEmail('bg', 'verify', {
      name: 'Иван',
      actionUrl: 'http://bg.localhost:3000/bg/potvardi-imeyl#token=bg.x',
      values: { hours: 48 },
    });
    expect(mail.subject).toBe('Потвърдете имейл адреса си');
    expect(mail.text).toContain('Здравейте, Иван,');
    expect(mail.text).toContain('48 часа');
    expect(mail.text).toContain(
      'Потвърди имейла: http://bg.localhost:3000/bg/potvardi-imeyl#token=bg.x',
    );
    expect(mail.html).toContain('lang="bg"');
    expect(mail.html).toContain('href="http://bg.localhost:3000/bg/potvardi-imeyl#token=bg.x"');
  });

  it('kullanıcı girdisini HTML içinde kaçışlar', () => {
    const mail = renderEmail('tr', 'accountExists', {
      name: '<img src=x onerror=alert(1)>',
      actionUrl: 'https://argus.com.tr/tr/sifremi-unuttum?a=1&b="2"',
    });
    expect(mail.html).not.toContain('<img');
    expect(mail.html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(mail.html).toContain('a=1&amp;b=&quot;2&quot;');
  });

  it('şifre değişti e-postasında uyarı var, bağlantı ve yok say metni yok', () => {
    const mail = renderEmail('en', 'passwordChanged', {
      name: 'Ann',
      values: { date: '07.12.2026' },
    });
    expect(mail.text).toContain('changed on 07.12.2026');
    expect(mail.text).toContain('contact our support team immediately');
    expect(mail.html).not.toContain('<a ');
    expect(mail.text).not.toContain('ignore this email');
  });

  it('escapeHtml', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;',
    );
  });
});
