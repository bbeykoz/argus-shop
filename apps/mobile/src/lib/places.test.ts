import { fakeFetch, memoryTokens } from '../test/fakes';
import { createApiClient } from './api/client';
import type { PlaceView } from './api/listing-types';
import { clearPlaceCache, loadPlaces } from './places';

const place = (code: string): PlaceView => ({
  id: `00000000-0000-4000-8000-0000000000${code}`,
  code,
  level: 1,
  name: code,
  lat: null,
  lng: null,
});

function api(fetch: typeof globalThis.fetch) {
  return createApiClient({
    baseUrl: 'https://api.test',
    tokens: memoryTokens(),
    context: () => ({ market: 'TR', locale: 'tr', deviceId: 'device-0123456789abcdef' }),
    unavailableMessage: () => 'yok',
    fetchImpl: fetch,
  });
}

beforeEach(() => clearPlaceCache());

describe('loadPlaces', () => {
  it('illeri ve ilçeleri üst birim başına bir kez çeker', async () => {
    const { fetch, calls } = fakeFetch({
      'GET /v1/places': (call) => ({
        status: 200,
        body: call.url.includes('parent=') ? [place('34')] : [place('06'), place('35')],
      }),
    });
    const client = api(fetch);
    await expect(loadPlaces(client, 'TR', 'tr')).resolves.toHaveLength(2);
    await loadPlaces(client, 'TR', 'tr');
    await expect(loadPlaces(client, 'TR', 'tr', 'il-1')).resolves.toEqual([place('34')]);
    expect(calls.map((c) => c.url)).toEqual(['/v1/places', '/v1/places?parent=il-1']);
  });

  it('hatayı önbellekte tutmaz', async () => {
    let fail = true;
    const { fetch, calls } = fakeFetch({
      'GET /v1/places': () => (fail ? { status: 500, body: {} } : { status: 200, body: [] }),
    });
    const client = api(fetch);
    await expect(loadPlaces(client, 'TR', 'tr')).resolves.toBeNull();
    fail = false;
    await expect(loadPlaces(client, 'TR', 'tr')).resolves.toEqual([]);
    expect(calls).toHaveLength(2);
  });
});
