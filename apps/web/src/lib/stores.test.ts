import { describe, expect, it } from 'vitest';
import {
  ACT_AS,
  ACTIVITY_ACTIONS,
  activityKey,
  activityTarget,
  followPath,
  isActivityAction,
  isDelegablePath,
  isQuotaError,
  isStoreMethod,
  looksLikeInviteCode,
  parsePlanChoice,
  STORE_SLUG,
  storePageIndexed,
  storeTab,
  suggestSlug,
} from './stores';

const ID = '0193a5b2-7c1e-7f00-8a00-000000000001';

describe('followPath', () => {
  it('mağaza ve satıcı takibinin ucu; bozuk hedefte istek atılmaz', () => {
    expect(followPath({ kind: 'store', slug: 'velo-bg' })).toBe('/v1/stores/velo-bg/follow');
    expect(followPath({ kind: 'seller', id: `tr_${ID}` })).toBe(`/v1/users/tr_${ID}/follow`);
    expect(followPath({ kind: 'store', slug: '../me' })).toBeNull();
    expect(followPath({ kind: 'seller', id: 'tr_1/../x' })).toBeNull();
  });
});

describe('isDelegablePath', () => {
  it('ilan ve mesaj uçları mağaza adına gider', () => {
    expect(isDelegablePath('GET', '/v1/me/listings?status=ACTIVE')).toBe(true);
    expect(isDelegablePath('GET', '/v1/me/listings/counts')).toBe(true);
    expect(isDelegablePath('POST', '/v1/me/listings')).toBe(true);
    expect(isDelegablePath('PATCH', `/v1/me/listings/${ID}`)).toBe(true);
    expect(isDelegablePath('POST', `/v1/me/listings/${ID}/publish`)).toBe(true);
    expect(isDelegablePath('POST', `/v1/me/listings/${ID}/photos/upload-url`)).toBe(true);
    expect(isDelegablePath('PUT', `/v1/me/listings/${ID}/photos/order`)).toBe(true);
    expect(isDelegablePath('DELETE', `/v1/me/listings/${ID}/photos/${ID}`)).toBe(true);
    expect(isDelegablePath('GET', `/v1/me/listings/${ID}/video`)).toBe(true);
    expect(isDelegablePath('POST', `/v1/me/listings/${ID}/video/upload-url`)).toBe(true);
    expect(isDelegablePath('POST', `/v1/me/listings/${ID}/video`)).toBe(true);
    expect(isDelegablePath('DELETE', `/v1/me/listings/${ID}/video`)).toBe(true);
    expect(isDelegablePath('GET', '/v1/conversations?page=2')).toBe(true);
    expect(isDelegablePath('POST', `/v1/conversations/${ID}/messages`)).toBe(true);
    expect(isDelegablePath('POST', `/v1/offers/${ID}/accept`)).toBe(true);
    expect(isDelegablePath('POST', '/v1/realtime/tickets')).toBe(true);
  });

  it('para, hesap ve mağaza yönetimi her zaman kişinin kendisi', () => {
    expect(isDelegablePath('GET', '/v1/me')).toBe(false);
    expect(isDelegablePath('GET', '/v1/me/wallet')).toBe(false);
    expect(isDelegablePath('GET', '/v1/me/store')).toBe(false);
    expect(isDelegablePath('POST', '/v1/me/store/team/invites')).toBe(false);
    expect(isDelegablePath('GET', `/v1/me/listings/${ID}/promotions`)).toBe(false);
    expect(isDelegablePath('POST', `/v1/me/listings/${ID}/promotions`)).toBe(false);
    expect(isDelegablePath('POST', '/v1/conversations')).toBe(false);
    expect(isDelegablePath('PUT', `/v1/me/listings/${ID}`)).toBe(false);
    expect(isDelegablePath('GET', '/v1/me/listingsx')).toBe(false);
  });
});

describe('etkinlik', () => {
  it('bilinen işlemler çeviri anahtarına; bilinmeyen değil', () => {
    expect(ACTIVITY_ACTIONS.every(isActivityAction)).toBe(true);
    expect(isActivityAction('wallet.withdraw')).toBe(false);
    expect(activityKey('listing.photo_added')).toBe('listing_photo_added');
  });

  it('hedef: ilan, silinmemişse; mesaj sohbete; teklif bağlantısız', () => {
    expect(activityTarget('listing.updated', ID)).toEqual({ kind: 'listing', id: ID });
    expect(activityTarget('listing.deleted', ID)).toBeNull();
    expect(activityTarget('message.sent', ID)).toEqual({ kind: 'conversation', id: ID });
    expect(activityTarget('offer.accepted', ID)).toBeNull();
    expect(activityTarget('listing.updated', null)).toBeNull();
  });
});

describe('mağaza formları', () => {
  it('adres önerisi Türkçe ve Kiril harfleri Latin harfe çevirir', () => {
    expect(suggestSlug('Çağlar Oto Galeri')).toBe('caglar-oto-galeri');
    expect(suggestSlug('Автокъща София')).toBe('avtokashta-sofia');
    expect(suggestSlug(`  ${'a'.repeat(39)} b`)).toBe('a'.repeat(39));
    expect(STORE_SLUG.test(suggestSlug('İstanbul Emlak'))).toBe(true);
    expect(STORE_SLUG.test('a--b')).toBe(false);
    expect(STORE_SLUG.test('-ab')).toBe(false);
  });

  it('paket seçimi "paket:ay"', () => {
    expect(parsePlanChoice('gallery:6')).toEqual({ plan: 'gallery', months: 6 });
    expect(parsePlanChoice('realEstateOffice:12')).toEqual({
      plan: 'realEstateOffice',
      months: 12,
    });
    expect(parsePlanChoice('gallery:0')).toBeNull();
    expect(parsePlanChoice('gallery:25')).toBeNull();
    expect(parsePlanChoice('gallery')).toBeNull();
    expect(parsePlanChoice(3)).toBeNull();
  });

  it('ödeme yöntemi ve davet kodu biçimi', () => {
    expect(isStoreMethod('CARD')).toBe(true);
    expect(isStoreMethod('CREDIT')).toBe(false);
    expect(looksLikeInviteCode('ABCD-EFGH-JKMN')).toBe(true);
    expect(looksLikeInviteCode(' abcdefghjkmn ')).toBe(true);
    expect(looksLikeInviteCode('ABC')).toBe(false);
  });

  it('mağaza adına çalışma çerezi değeri genel kimlik biçiminde', () => {
    expect(ACT_AS.test(`tr_${ID}`)).toBe(true);
    expect(ACT_AS.test(ID)).toBe(false);
  });
});

describe('isQuotaError', () => {
  it('yalnızca kota aşımı kodu', () => {
    expect(isQuotaError({ code: 'listing.errors.quotaExceeded' })).toBe(true);
    expect(isQuotaError({ code: 'listing.errors.notFound' })).toBe(false);
  });
});

describe('mağaza sekmesi (giydirme d1)', () => {
  it('adresten; geçersizse Ürünler, eski yorum bağlantısı Değerlendirmeler', () => {
    expect(storeTab({})).toBe('products');
    expect(storeTab({ tab: 'about' })).toBe('about');
    expect(storeTab({ tab: 'bozuk' })).toBe('products');
    expect(storeTab({ tab: ['about', 'reviews'] })).toBe('products');
    expect(storeTab({ rating: '5' })).toBe('reviews');
    expect(storeTab({ tab: 'products', rating: '5' })).toBe('products');
  });
});

describe('storePageIndexed', () => {
  it('yalın sayfa ve sekme indekslenir; arama, yorum süzgeci ve sayfa indekslenmez', () => {
    expect(storePageIndexed({})).toBe(true);
    expect(storePageIndexed({ tab: 'about' })).toBe(true);
    expect(storePageIndexed({ q: 'kaban' })).toBe(false);
    expect(storePageIndexed({ rating: '5' })).toBe(false);
    expect(storePageIndexed({ pick: 'ilan' })).toBe(false);
    expect(storePageIndexed({ reviews: 'imlec' })).toBe(false);
    expect(storePageIndexed({ page: '2' })).toBe(false);
  });
});
