// Karışık yük testi (Faz 9g-2, ADR-0078): 1.000 sanal kullanıcıya rampa.
//   anonim gezinme (web SSR sayfaları) + girişli mobil benzeri API kullanımı.
// Çalıştırma ve okuma: infra/k6/README.md
import { check, group, sleep } from 'k6';
import http from 'k6/http';
import { API_URL, LOCALE, PATHS, QUERIES, WEB_URL } from './lib/config.js';
import { loadData, pick } from './lib/data.js';

const PEAK = Number(__ENV.PEAK_VUS || 1000);
// Ziyaretçilerin %60'ı anonim web, %40'ı girişli uygulama kullanıcısı.
const WEB_SHARE = Number(__ENV.WEB_SHARE || 0.6);
const RAMP = __ENV.RAMP || '3m';
const HOLD = __ENV.HOLD || '5m';

const stages = (target) => [
  { duration: RAMP, target },
  { duration: HOLD, target },
  { duration: '1m', target: 0 },
];

export const options = {
  setupTimeout: '5m',
  scenarios: {
    web: {
      executor: 'ramping-vus',
      exec: 'browse',
      startVUs: 0,
      stages: stages(Math.round(PEAK * WEB_SHARE)),
      gracefulRampDown: '30s',
    },
    app: {
      executor: 'ramping-vus',
      exec: 'useApp',
      startVUs: 0,
      stages: stages(PEAK - Math.round(PEAK * WEB_SHARE)),
      gracefulRampDown: '30s',
    },
  },
  // Kabul ölçütü (FAZLAR.md Faz 9): p95 < 500 ms, hata oranı < %1. setup istekleri hariç.
  thresholds: {
    'http_req_duration{scenario:web}': ['p(95)<500'],
    'http_req_duration{scenario:app}': ['p(95)<500'],
    'http_req_failed{scenario:web}': ['rate<0.01'],
    'http_req_failed{scenario:app}': ['rate<0.01'],
    checks: ['rate>0.99'],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

export function setup() {
  return loadData({ withTokens: true });
}

const think = () => sleep(1 + Math.random() * 2);

const page = (path, name) => {
  const res = http.get(`${WEB_URL}/${LOCALE}${path}`, { tags: { name } });
  check(res, { [`${name} 200`]: (r) => r.status === 200 });
};

/** Anonim ziyaretçi: ana sayfa, kategori, arama, ilan, benzer ilan. */
export function browse(data) {
  group('web', () => {
    page('', 'web home');
    think();
    page(`${PATHS.category}/${pick(data.categories).slug}`, 'web category');
    think();
    page(`${PATHS.search}?q=${encodeURIComponent(pick(QUERIES))}`, 'web search');
    think();
    page(`${PATHS.listing}/${pick(data.listings).param}`, 'web listing');
    think();
  });
}

const api = (path, token, name) => {
  const res = http.get(`${API_URL}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    tags: { name },
  });
  check(res, { [`${name} 200`]: (r) => r.status === 200 });
  return res;
};

/** Girişli uygulama kullanıcısı: rozetler, gelen kutusu, bildirim, sipariş, arama, ilan. */
export function useApp(data) {
  const token = data.tokens[(__VU - 1) % data.tokens.length];
  group('app', () => {
    api('/v1/conversations/unread', token, 'api unread');
    api('/v1/notifications/unread', token, 'api notifications unread');
    const inbox = api('/v1/conversations', token, 'api inbox');
    think();
    const first = inbox.status === 200 ? (inbox.json().items || [])[0] : undefined;
    if (first) {
      api(`/v1/conversations/${first.id}/messages`, token, 'api messages');
      think();
    }
    api('/v1/notifications', token, 'api notifications');
    api('/v1/orders?role=buyer', token, 'api orders');
    think();
    const category = pick(data.categories);
    api(`/v1/search?category=${category.id}`, token, 'api search category');
    api(`/v1/search?q=${encodeURIComponent(pick(QUERIES))}`, token, 'api search text');
    think();
    const listing = pick(data.listings);
    api(`/v1/listings/${listing.id}`, token, 'api listing');
    api('/v1/me/favorites', token, 'api favorites');
    think();
  });
}
