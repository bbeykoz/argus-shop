import http from 'k6/http';
import { API_URL, LOGIN_USERS, PASSWORD, QUERIES, benchEmail } from './config.js';

const JSON_HEADERS = { 'Content-Type': 'application/json' };

/** Kategori ağacından tüm sayfa slug'ları ve kimlikleri. */
function categories() {
  const res = http.get(`${API_URL}/v1/categories`, { tags: { name: 'setup' } });
  if (res.status !== 200) throw new Error(`Kategori ağacı alınamadı: ${res.status}`);
  const out = [];
  const walk = (nodes) => {
    for (const node of nodes) {
      out.push({ id: node.id, slug: node.slug });
      walk(node.children || []);
    }
  };
  walk(res.json());
  return out;
}

/** Arama sonuçlarından ilan kimlikleri ve web adresi parçaları. */
function listings() {
  const out = [];
  for (const q of QUERIES) {
    const res = http.get(`${API_URL}/v1/search?q=${encodeURIComponent(q)}&size=48`, {
      tags: { name: 'setup' },
    });
    if (res.status !== 200) continue;
    for (const item of res.json().items) {
      const uuid = item.id.replace(/^[a-z]{2}_/, '');
      out.push({ id: item.id, param: item.slug ? `${item.slug}-${uuid}` : uuid });
    }
  }
  if (out.length === 0) throw new Error('Aramada ilan yok: önce tohum ve search-reindex.');
  return out;
}

/** Yük kullanıcılarıyla giriş (gerçek argon2 doğrulaması), 50'lik gruplar halinde. */
function tokens() {
  const out = [];
  for (let from = 0; from < LOGIN_USERS; from += 50) {
    const batch = [];
    for (let n = from; n < Math.min(LOGIN_USERS, from + 50); n += 1) {
      batch.push({
        method: 'POST',
        url: `${API_URL}/v1/auth/login`,
        body: JSON.stringify({ email: benchEmail(n), password: PASSWORD, deviceName: 'k6' }),
        params: { headers: JSON_HEADERS, tags: { name: 'setup' } },
      });
    }
    for (const res of http.batch(batch)) {
      if (res.status === 200 && res.json().accessToken) out.push(res.json().accessToken);
    }
  }
  if (out.length === 0) throw new Error('Hiçbir yük kullanıcısı giriş yapamadı.');
  return out;
}

export function loadData({ withTokens }) {
  return {
    categories: categories(),
    listings: listings(),
    tokens: withTokens ? tokens() : [],
  };
}

export const pick = (list) => list[Math.floor(Math.random() * list.length)];
