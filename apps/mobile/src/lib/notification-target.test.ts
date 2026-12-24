import { parseEnv } from './env';
import {
  appRouteFor,
  appRouteForPath,
  pushTargetOf,
  redirectLink,
  siteUrlFor,
} from './notification-target';

const ID = '0f8a7c1e-5b6d-4e2f-9a3b-1c2d3e4f5a6b';
const ENV = parseEnv({
  apiUrl: 'https://api.argus.com.tr',
  siteUrlTr: 'https://argus.com.tr',
  siteUrlBg: 'https://argus.bg',
});

describe('appRouteFor', () => {
  it('uygulamanın açtığı sayfaları ekrana çevirir', () => {
    expect(appRouteFor({ page: 'listing', params: { slug: `bisiklet-${ID}` } })).toBe(
      `/listing/${ID}`,
    );
    expect(appRouteFor({ page: 'conversation', params: { id: 'tr_c1' } })).toBe(
      '/conversation/tr_c1',
    );
    expect(appRouteFor({ page: 'messages' })).toBe('/messages');
    expect(appRouteFor({ page: 'notifications' })).toBe('/notifications');
    expect(appRouteFor({ page: 'order', params: { id: `tr_${ID}` } })).toBe(`/order/tr_${ID}`);
    expect(appRouteFor({ page: 'userProfile', params: { id: `bg_${ID}` } })).toBe(`/user/bg_${ID}`);
    expect(appRouteFor({ page: 'store', params: { slug: 'oto-yildiz' } })).toBe(
      '/store/oto-yildiz',
    );
    expect(appRouteFor({ page: 'userProfile', params: { id: 'x' } })).toBeNull();
    expect(appRouteFor({ page: 'store', params: { slug: '../x' } })).toBeNull();
    expect(appRouteFor({ page: 'accountListings' })).toBe('/my-listings');
  });

  it('ekranı olmayan ya da bozuk hedef null', () => {
    expect(appRouteFor({ page: 'order', params: { id: 'tr_o1' } })).toBeNull();
    expect(appRouteFor({ page: 'accountSupportTicket', params: { id: 'tr_s1' } })).toBeNull();
    expect(appRouteFor({ page: 'listing', params: { slug: 'kimliksiz' } })).toBeNull();
    expect(appRouteFor({ page: 'listing' })).toBeNull();
    expect(appRouteFor({ page: 'conversation', params: { id: '../x' } })).toBeNull();
  });
});

describe('appRouteForPath', () => {
  it('üç dilde site yolunu eşler', () => {
    expect(appRouteForPath(`/tr/ilan/bisiklet-${ID}`)).toBe(`/listing/${ID}`);
    expect(appRouteForPath('/bg/saobshteniya/bg_c9')).toBe('/conversation/bg_c9');
    expect(appRouteForPath('/en/messages')).toBe('/messages');
    expect(appRouteForPath('/tr/bildirimler/')).toBe('/notifications');
    expect(appRouteForPath('/tr/hesabim')).toBeNull();
    expect(appRouteForPath('/xx/ilan/a')).toBeNull();
  });
});

describe('siteUrlFor', () => {
  it('ekranı olmayan hedefin sitedeki adresi; bilinmeyen sayfa null', () => {
    expect(siteUrlFor(ENV, 'BG', 'bg', { page: 'notifications' })).toBe(
      'https://argus.bg/bg/izvestiya',
    );
    expect(siteUrlFor(ENV, 'TR', 'tr', { page: 'yok' })).toBeNull();
  });
});

describe('pushTargetOf', () => {
  it('push verisinden hedef; dize olmayan parametre atılır', () => {
    expect(pushTargetOf({ url: 'x', page: 'conversation', params: { id: 'tr_c1', n: 1 } })).toEqual(
      { page: 'conversation', params: { id: 'tr_c1' } },
    );
    expect(pushTargetOf({ page: 'messages' })).toEqual({ page: 'messages' });
    expect(pushTargetOf({ page: 'messages', params: null })).toEqual({ page: 'messages' });
    expect(pushTargetOf({ page: 3 })).toBeNull();
    expect(pushTargetOf({ page: 'x', params: 'y' })).toBeNull();
    expect(pushTargetOf(null)).toBeNull();
    expect(pushTargetOf('x')).toBeNull();
  });
});

describe('redirectLink', () => {
  it('site alan adından gelen adres ara durağa gider; tanınmayan yol ana sayfa', () => {
    const listing = `https://argus.com.tr/tr/ilan/bisiklet-${ID}`;
    expect(redirectLink(listing, ENV)).toBe(`/open?url=${encodeURIComponent(listing)}`);
    expect(redirectLink('https://argus.bg/bg/saobshteniya/bg_c1?x=1', ENV)).toBe(
      `/open?url=${encodeURIComponent('https://argus.bg/bg/saobshteniya/bg_c1?x=1')}`,
    );
    expect(redirectLink('https://argus.com.tr/tr/hesabim', ENV)).toBe('/');
  });

  it('uygulama şeması, yol ve başka alan adları olduğu gibi kalır', () => {
    expect(redirectLink('argus://notifications', ENV)).toBe('argus://notifications');
    expect(redirectLink('/conversation/tr_c1', ENV)).toBe('/conversation/tr_c1');
    expect(redirectLink('https://evil.example/tr/ilan/x', ENV)).toBe(
      'https://evil.example/tr/ilan/x',
    );
  });
});
