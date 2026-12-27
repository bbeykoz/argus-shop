import type { NewsletterContent } from './newsletter-content.service.js';
import { renderNewsletter } from './newsletter-mail.js';

const ID = '0190c2f0-0000-7000-8000-000000000001';
const tryMoney = (amountMinor: number) => ({ amountMinor, currency: 'TRY' as const });
const product = {
  id: ID,
  slug: 'keten-ceket',
  title: 'Keten ceket <b>',
  price: tryMoney(75_000),
  previousPrice: tryMoney(100_000),
  cover: 'https://cdn.example/a.webp?x=1&y=2',
  store: 'Moda & Stil',
};
const coupon = {
  code: 'ARGUS50',
  source: 'PLATFORM' as const,
  kind: 'FIXED' as const,
  amount: tryMoney(5_000),
  percentBps: null,
  maxDiscount: null,
  minBasket: tryMoney(100_000),
  endsAt: '2027-01-15T20:59:00.000Z',
  personal: false,
  store: null,
};
const render = (content: Partial<NewsletterContent>, locale: 'tr' | 'bg' | 'en' = 'tr') =>
  renderNewsletter({
    locale,
    baseUrl: 'https://argus.example',
    timeZone: 'Europe/Istanbul',
    content: { drops: [], popular: [], coupons: [], ...content },
    unsubscribeUrl: 'https://argus.example/tr/bulten-iptal#token=tr.x',
  });

describe('renderNewsletter', () => {
  it('ürün, eski fiyat, indirim, kupon ve çıkış bağlantısı', () => {
    const mail = render({ drops: [product], coupons: [coupon] });
    expect(mail.subject).toContain('1 ürün');
    expect(mail.html).toContain(`https://argus.example/tr/ilan/keten-ceket-${ID}`);
    expect(mail.html).toContain('%25 indirim');
    expect(mail.html).toContain('ARGUS50');
    expect(mail.html).toContain('15.01.2027');
    expect(mail.html).toContain('bulten-iptal#token=tr.x');
    expect(mail.text).toContain('bulten-iptal#token=tr.x');
    expect(mail.text).toContain('ARGUS50');
    // İzleme yok: adreslerde sorgu parametresi eklenmez.
    expect(mail.text).not.toContain('utm_');
  });

  it('satıcının yazdığı başlık ve mağaza adı kaçışlanır', () => {
    const { html } = render({ drops: [product] });
    expect(html).not.toContain('<b>');
    expect(html).toContain('Keten ceket &lt;b&gt;');
    expect(html).toContain('Moda &amp; Stil');
    expect(html).toContain('a.webp?x=1&amp;y=2');
  });

  it('indirimsiz, fotoğrafsız ürün ve yüzde kuponu; konu değişir', () => {
    const plain = { ...product, previousPrice: null, cover: null, store: null };
    const mail = render(
      {
        popular: [plain, { ...plain, id: ID.replace(/1$/, '2') }],
        coupons: [{ ...coupon, percentBps: 1_500, amount: null, minBasket: tryMoney(0) }],
      },
      'en',
    );
    expect(mail.subject).toBe('Popular on Argus this week');
    expect(mail.html).toContain('15% off');
    expect(mail.html).not.toContain('<img');
    expect(mail.html).not.toContain('line-through');
    expect(mail.html).not.toContain('Basket of at least');
    expect(mail.text).not.toContain('→');
  });

  it('Bulgarca', () => {
    expect(render({ drops: [product, product] }, 'bg').subject).toContain('2 продукта');
  });
});
