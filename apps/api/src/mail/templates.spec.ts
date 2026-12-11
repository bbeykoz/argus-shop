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

  it('fiyat düşüşü özetinde bağlantılı liste ve kapatma notu', () => {
    const mail = renderEmail('bg', 'priceDrops', {
      name: 'Иван',
      actionUrl: 'https://argus.bg/bg/profil/lyubimi',
      values: { count: 2 },
      items: [
        { text: 'Колело <ново>: 250 € → 200 €', url: 'https://argus.bg/bg/obyava/koleło-1' },
        { text: 'Каска: 40 € → 30 €', url: 'https://argus.bg/bg/obyava/kaska-2' },
      ],
    });
    expect(mail.subject).toBe('Поевтиняване в любимите ви обяви');
    expect(mail.text).toContain('2 обяви от любимите ви поевтиняха');
    expect(mail.text).toContain('- Каска: 40 € → 30 €\n  https://argus.bg/bg/obyava/kaska-2');
    expect(mail.text).toContain('най-много едно резюме на ден');
    expect(mail.html).toContain('Колело &lt;ново&gt;');
    expect(mail.html.match(/<li /g)).toHaveLength(2);
  });

  it('DSA bildirimi e-postasında alt bilgi hesaba değil bildirime atıf yapar', () => {
    const mail = renderEmail('tr', 'dsaNoticeReceived', {
      name: 'Deniz',
      values: { reference: 'ABC123' },
    });
    expect(mail.text).toContain('içerik bildirimi nedeniyle');
    expect(mail.text).not.toContain('hesabınızla ilgili');
    const account = renderEmail('tr', 'passwordChanged', { name: 'Deniz', values: { date: '1' } });
    expect(account.text).toContain('hesabınızla ilgili');
  });

  it('escapeHtml', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;',
    );
  });
});
