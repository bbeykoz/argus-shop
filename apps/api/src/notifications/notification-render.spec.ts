import { createTranslator } from '@argus/i18n';
import { describe, expect, it } from 'vitest';
import {
  notificationView,
  renderNotificationEmail,
  renderPush,
  renderSms,
  targetOf,
  targetUrl,
  valuesOf,
} from './notification-render.js';

const ORDER = {
  orderId: 'tr_0193a5b2-7c1e-7f00-8a00-000000000001',
  listingTitle: 'Siyah deri bot',
  amount: { amountMinor: 237_500, currency: 'TRY' },
};

describe('Soru-Cevap bildirimleri (giydirme e3)', () => {
  const data = {
    listing: 'siyah-deri-bot-0193a5b2-7c1e-7f00-8a00-000000000001',
    listingTitle: 'Siyah deri bot',
  };

  it('ilanın Soru-Cevap sekmesine gider', () => {
    const target = targetOf('questionAnswered', data);
    expect(target).toEqual({
      page: 'listing',
      params: { slug: data.listing },
      hash: 'tab-questions',
    });
    expect(targetUrl('https://argus.example', 'tr', target)).toBe(
      `https://argus.example/tr/ilan/${data.listing}#tab-questions`,
    );
  });

  it('üç dilde metin; gizlemede gerekçe', () => {
    const note = 'Hakaret içeriyor.';
    for (const locale of ['tr', 'bg', 'en'] as const) {
      expect(renderPush(locale, 'questionReceived', data).body).toContain(data.listingTitle);
      expect(renderPush(locale, 'questionHidden', { ...data, note }).body).toContain(note);
      for (const type of [
        'questionReceived',
        'questionAnswered',
        'questionHidden',
        'questionAnswerRemoved',
      ] as const) {
        const mail = renderNotificationEmail(
          locale,
          type,
          { ...data, note },
          'Ayşe',
          'https://x/y',
        );
        expect(mail?.text).toContain(data.listingTitle);
      }
    }
  });
});

describe('alım ilanı bildirimleri (ADR-0134)', () => {
  const data = {
    requestId: 'tr_0193a5b2-7c1e-7f00-8a00-000000000001',
    requestTitle: 'iPhone 13, 128 GB',
    listingTitle: 'iPhone 13 kutulu',
    note: 'Yasaklı ürün aranıyor.',
  };

  it('öneri alım ilanının sayfasına, gizleme listeye gider', () => {
    expect(targetOf('buyRequestOffer', data)).toEqual({
      page: 'buyRequest',
      params: { id: data.requestId },
    });
    expect(targetOf('buyRequestOffer', {})).toEqual({ page: 'accountBuyRequests' });
    expect(targetOf('buyRequestHidden', data)).toEqual({ page: 'accountBuyRequests' });
  });

  it('üç dilde metin; gizlemede gerekçe', () => {
    for (const locale of ['tr', 'bg', 'en'] as const) {
      const offer = renderNotificationEmail(locale, 'buyRequestOffer', data, 'Ayşe', 'https://x/y');
      expect(offer?.text).toContain(data.requestTitle);
      expect(offer?.text).toContain(data.listingTitle);
      const hidden = renderNotificationEmail(
        locale,
        'buyRequestHidden',
        data,
        'Ayşe',
        'https://x/y',
      );
      expect(hidden?.text).toContain(data.note);
      expect(renderPush(locale, 'buyRequestOffer', data).body).toContain(data.requestTitle);
    }
  });
});

describe('ilan videosunun kararı (ADR-0123)', () => {
  const data = {
    listing: 'renault-clio-0193a5b2-7c1e-7f00-8a00-000000000001',
    listingId: '0193a5b2-7c1e-7f00-8a00-000000000001',
    listingTitle: 'Renault Clio',
  };

  it('onay ilan sayfasına, ret yeni videonun yükleneceği sayfaya gider', () => {
    expect(targetOf('listingVideoApproved', data)).toEqual({
      page: 'listing',
      params: { slug: data.listing },
    });
    expect(targetOf('listingVideoRejected', data)).toEqual({
      page: 'editListing',
      params: { id: data.listingId },
    });
    expect(targetOf('listingVideoRejected', {})).toEqual({ page: 'accountListings' });
  });

  it('ret e-postası nedeni ve notu üç dilde yazar; onayda e-posta gitmez', () => {
    for (const locale of ['tr', 'bg', 'en'] as const) {
      const reject = (extra: object) =>
        renderPush(locale, 'listingVideoRejected', { ...data, ...extra }).body;
      const reason = createTranslator(locale)('listing.rejectReasons.CONTACT_INFO');
      expect(reject({ code: 'CONTACT_INFO' })).toContain(reason);
      expect(reject({ code: 'OTHER', note: 'Karanlık çekim.' })).toContain('Karanlık çekim.');
      const mail = renderNotificationEmail(
        locale,
        'listingVideoRejected',
        { ...data, code: 'CONTACT_INFO', note: 'Karanlık çekim.' },
        'Ayşe',
        'https://x/y',
      );
      expect(mail?.text).toContain(data.listingTitle);
      expect(mail?.text).toContain(reason);
      expect(mail?.text).toContain('Karanlık çekim.');
      expect(renderPush(locale, 'listingVideoApproved', data).body).toContain(data.listingTitle);
    }
    expect(
      renderNotificationEmail('tr', 'listingVideoApproved', data, 'Ayşe', 'https://x/y'),
    ).toBeNull();
  });
});

describe('favorilere özel fiyat (ADR-0130)', () => {
  const data = {
    listing: 'siyah-deri-bot-0193a5b2-7c1e-7f00-8a00-000000000001',
    listingTitle: 'Siyah deri bot',
    amount: { amountMinor: 90_000, currency: 'TRY' as const },
    hours: 24,
  };

  it('ilan sayfasındaki özel fiyat kutusuna gider; tutar ve süre üç dilde yazılır', () => {
    expect(targetOf('favoriteOffer', data)).toEqual({
      page: 'listing',
      params: { slug: data.listing },
      hash: 'favorite-offer',
    });
    for (const locale of ['tr', 'bg', 'en'] as const) {
      expect(renderPush(locale, 'favoriteOffer', data).body).toMatch(/900/);
      const mail = renderNotificationEmail(locale, 'favoriteOffer', data, 'Ayşe', 'https://x/y');
      expect(mail?.text).toContain('24');
      expect(renderSms(locale, 'favoriteOffer', data, 'https://x/y')).toBeNull();
    }
    expect(valuesOf('favoriteOffer', {}, 'tr')).toEqual({ listingTitle: '', hours: 0 });
  });
});

describe('tatilden dönen satıcı (ADR-0136)', () => {
  const data = {
    listing: 'siyah-deri-bot-0193a5b2-7c1e-7f00-8a00-000000000001',
    listingTitle: 'Siyah deri bot',
    seller: 'Ayşe',
  };

  it('favorideki ilana gider; satıcı ve ilan üç dilde yazılır', () => {
    expect(targetOf('sellerBack', data)).toEqual({
      page: 'listing',
      params: { slug: data.listing },
    });
    for (const locale of ['tr', 'bg', 'en'] as const) {
      const { body } = renderPush(locale, 'sellerBack', data);
      expect(body).toContain('Ayşe');
      expect(body).toContain('Siyah deri bot');
    }
    expect(valuesOf('sellerBack', {}, 'tr')).toEqual({ seller: '', listingTitle: '' });
  });
});

describe('garaj hatırlatması (ADR-0141)', () => {
  it('garaj sayfasına gider; işlem ve kalan gün üç dilde yazılır', () => {
    expect(targetOf('garageReminder', {})).toEqual({ page: 'accountGarage' });
    for (const locale of ['tr', 'bg', 'en'] as const) {
      const push = (days: number) =>
        renderPush(locale, 'garageReminder', { item: 'Clio', reminder: 'inspection', days }).body;
      expect(push(7)).toContain('Clio');
      expect(push(7)).toContain('7');
      expect(new Set([push(0), push(1), push(7)]).size).toBe(3);
    }
    expect(
      renderPush('tr', 'garageReminder', { item: 'Clio', reminder: 'inspection', days: 7 }).body,
    ).toBe('Clio: muayene için 7 gün kaldı.');
    expect(valuesOf('garageReminder', {}, 'tr')).toEqual({ item: '', reminder: '', days: 0 });
  });
});

describe('gezme randevusu (ADR-0149)', () => {
  const data = { listingTitle: 'Deniz manzaralı daire', person: 'Ayşe', when: '05.01.2027 14:30' };

  it('randevular sayfasına gider; ilan ve saat üç dilde, e-postada da yazılır', () => {
    for (const type of ['viewingBooked', 'viewingCancelled', 'viewingReminder'] as const) {
      expect(targetOf(type, data)).toEqual({ page: 'accountViewings' });
      for (const locale of ['tr', 'bg', 'en'] as const) {
        const { body } = renderPush(locale, type, data);
        expect(body).toContain(data.listingTitle);
        expect(body).toContain(data.when);
        const email = renderNotificationEmail(locale, type, data, 'Ali', 'https://argus.test');
        expect(email?.text).toContain(data.when);
      }
    }
    expect(renderPush('tr', 'viewingBooked', data).body).toContain('Ayşe');
  });

  it('garaj hatırlatmasının da e-postası vardır', () => {
    const reminder = { item: 'Clio', reminder: 'inspection', days: 7 };
    const email = renderNotificationEmail(
      'tr',
      'garageReminder',
      reminder,
      'Ali',
      'https://a.test',
    );
    expect(email?.text).toContain('Clio: muayene için 7 gün kaldı.');
  });
});

describe('birlikte seçelim (ADR-0143)', () => {
  it('listeye gider; oy verenin adı ve listenin adı üç dilde yazılır', () => {
    const data = { board: 'abcdefghijklmnop', boardTitle: 'Yeni araba', name: 'Ayşe' };
    expect(targetOf('boardVote', data)).toEqual({
      page: 'board',
      params: { token: 'abcdefghijklmnop' },
    });
    expect(targetOf('boardVote', {})).toEqual({ page: 'account' });
    for (const locale of ['tr', 'bg', 'en'] as const) {
      const { body } = renderPush(locale, 'boardVote', data);
      expect(body).toContain('Ayşe');
      expect(body).toContain('Yeni araba');
      expect(renderPush(locale, 'boardVote', { ...data, boardTitle: '' }).body).not.toContain('""');
    }
    expect(valuesOf('boardVote', {}, 'tr')).toEqual({
      name: '',
      boardTitle: '',
      hasTitle: 'no',
    });
  });
});

describe('sipariş bildirimleri (Faz 5g)', () => {
  it('sipariş sayfasına, çekim bildirimi cüzdana gider', () => {
    expect(targetOf('orderPaid', ORDER)).toEqual({
      page: 'order',
      params: { id: ORDER.orderId },
    });
    expect(targetOf('withdrawalPaid', { withdrawalId: 'tr_x', amount: ORDER.amount })).toEqual({
      page: 'accountWallet',
    });
  });

  it('tutar dilde biçimlenir, saat hatırlatmada gelir', () => {
    expect(valuesOf('orderPaid', ORDER, 'tr')).toEqual({
      listingTitle: 'Siyah deri bot',
      amount: '₺2.375,00',
    });
    expect(valuesOf('shipDeadlineSoon', { ...ORDER, hours: 5 })).toEqual({
      listingTitle: 'Siyah deri bot',
      hours: 5,
    });
    expect(renderPush('en', 'shipDeadlineSoon', { ...ORDER, hours: 5 }).body).toBe(
      'Ship the order for "Siyah deri bot" within 5 hours. After the deadline the buyer can cancel it.',
    );
  });

  it('mağaza aboneliği: kalan gün, yenileme türü ve neden; hedef Mağazam', () => {
    const data = {
      plan: 'gallery',
      days: 3,
      renew: 'auto',
      amount: { amountMinor: 149_900, currency: 'TRY' as const },
    };
    expect(valuesOf('storeExpiring', data, 'tr')).toEqual({
      listingTitle: '',
      days: 3,
      renew: 'auto',
      amount: '₺1.499,00',
    });
    expect(renderPush('tr', 'storeExpiring', data).body).toBe(
      'Mağaza aboneliğiniz 3 gün sonra bitiyor. Süre dolmadan cüzdanınızdan ₺1.499,00 ödenerek otomatik yenilenecek; bakiyenizi kontrol edin.',
    );
    expect(
      renderPush('bg', 'storeRenewalFailed', {
        plan: 'gallery',
        reason: 'planUnavailable',
        days: 1,
      }).body,
    ).toContain('вече не се предлага');
    expect(renderPush('en', 'storeRenewed', { ...data, months: 3 }).body).toMatch(
      /^Your store subscription was extended by 3 months; TRY\s1,499\.00 was paid from your wallet\.$/,
    );
    expect(targetOf('storeExpired', { plan: 'gallery' })).toEqual({ page: 'accountStore' });
  });

  it('gizlenen yorum: gerekçe metinde, hedef sipariş (ADR-0065)', () => {
    const data = { ...ORDER, note: 'Satıcıya yönelik hakaret içeriyor.' };
    expect(targetOf('reviewHidden', data)).toEqual({
      page: 'order',
      params: { id: ORDER.orderId },
    });
    for (const locale of ['tr', 'bg', 'en'] as const) {
      expect(renderPush(locale, 'reviewHidden', data).body).toContain(data.note);
      const mail = renderNotificationEmail(locale, 'reviewHidden', data, 'Ayşe', 'https://x/y');
      expect(mail?.text).toContain(data.note);
    }
  });

  it('zil görünümü tutarı istemciye bırakır', () => {
    const view = notificationView('TR', {
      id: '0193a5b2-7c1e-7f00-8a00-000000000009',
      type: 'orderPaid',
      data: ORDER,
      readAt: null,
      createdAt: new Date('2026-12-09T07:00:00Z'),
    });
    expect(view).toMatchObject({
      category: 'orders',
      amount: ORDER.amount,
      values: { listingTitle: 'Siyah deri bot' },
      target: { page: 'order' },
    });
  });

  it('SMS yalnızca kritik türlerde; her türün e-postası var', () => {
    expect(renderSms('bg', 'orderPaid', ORDER, 'https://x')).toContain('https://x');
    expect(renderSms('tr', 'orderShipped', ORDER, 'https://x')).toBeNull();
    expect(renderSms('tr', 'approveDeadlineSoon', ORDER, 'https://x')).toBeNull();
    const mail = renderNotificationEmail('tr', 'orderDelivered', ORDER, 'Ayşe', 'https://x/o');
    expect(mail?.subject).toBe('Siparişiniz teslim edildi');
    expect(mail?.text).toContain('Siparişi aç: https://x/o');
    expect(mail?.text).toContain('kapatılamaz');
  });
});
