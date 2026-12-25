import { act, fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { Alert } from 'react-native';
import PostTab from '../../app/(tabs)/post';
import SellScreen from '../../app/sell';
import type { CategoryNode, PlaceView } from '../../lib/api/listing-types';
import type { AttributeDef } from '../../lib/api/sell-types';
import { clearCategoryCache } from '../../lib/catalog';
import { clearPlaceCache } from '../../lib/places';
import { testFiles } from '../files';
import { fakeFetch, memoryTokens, SESSION, type FakeRoute } from '../fakes';
import { ME, renderApp } from '../render';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Stack: { Screen: () => null },
}));

const SHOES = '33333333-3333-4333-8333-333333333333';
const EPIN = '55555555-5555-4555-8555-555555555555';
const LISTING = '77777777-7777-4777-8777-777777777777';
const VERIFIED = { ...ME, phoneVerified: true, kycLevel: 1 };

const TREE: CategoryNode[] = [
  {
    id: '22222222-2222-4222-8222-222222222222',
    key: 'fashion',
    name: 'Moda',
    slug: 'moda',
    listingType: 'PHYSICAL',
    icon: null,
    children: [
      {
        id: SHOES,
        key: 'shoes',
        name: 'Ayakkabı',
        slug: 'ayakkabi',
        listingType: 'PHYSICAL',
        icon: null,
        children: [],
      },
    ],
  },
  {
    id: '44444444-4444-4444-8444-444444444444',
    key: 'digital',
    name: 'Dijital',
    slug: 'dijital',
    listingType: 'DIGITAL',
    icon: null,
    children: [
      {
        id: EPIN,
        key: 'epin',
        name: 'E-pin',
        slug: 'e-pin',
        listingType: 'DIGITAL',
        icon: null,
        children: [],
      },
    ],
  },
  {
    id: '66666666-6666-4666-8666-666666666666',
    key: 'cosmetics',
    name: 'Kozmetik',
    slug: 'kozmetik',
    listingType: 'PHYSICAL',
    icon: null,
    children: [],
  },
];

const SIZE: AttributeDef = {
  key: 'size',
  type: 'SELECT',
  name: 'Numara',
  unit: null,
  hint: null,
  required: true,
  dependsOn: null,
  min: null,
  max: null,
  maxLength: null,
  options: [
    { value: '42', label: '42' },
    { value: '43', label: '43' },
  ],
};

const PROVINCE: PlaceView = {
  id: 'p34',
  code: '34',
  level: 1,
  name: 'İstanbul',
  lat: null,
  lng: null,
};
const DISTRICT: PlaceView = {
  id: 'p3401',
  code: '3401',
  level: 2,
  name: 'Kadıköy',
  lat: null,
  lng: null,
};

const ticket = (key: string) => ({
  status: 200,
  body: { key, uploadUrl: `http://s3.local/${key}`, headers: {}, expiresIn: 300 },
});

/** Akışın bütün uçları; testler bazılarını değiştirir. */
function sellRoutes(overrides: Record<string, FakeRoute> = {}) {
  let polls = 0;
  return fakeFetch({
    'GET /v1/me': () => ({ status: 200, body: VERIFIED }),
    'POST /v1/listing-suggestions/upload-url': () => ticket('uploads/suggestions/tr/u1/a.jpg'),
    'POST /v1/listing-suggestions': () => ({
      status: 200,
      body: {
        categories: [
          { id: SHOES, name: 'Ayakkabı', parents: ['Moda'], listingType: 'PHYSICAL' },
          { id: EPIN, name: 'E-pin', parents: ['Dijital'], listingType: 'DIGITAL' },
        ],
        title: 'Spor ayakkabı 42 numara',
      },
    }),
    'GET /v1/categories': () => ({ status: 200, body: TREE }),
    [`GET /v1/categories/${SHOES}/attributes`]: () => ({
      status: 200,
      body: { categoryId: SHOES, listingType: 'PHYSICAL', attributes: [SIZE] },
    }),
    [`GET /v1/categories/${EPIN}/attributes`]: () => ({
      status: 200,
      body: { categoryId: EPIN, listingType: 'DIGITAL', attributes: [] },
    }),
    'POST /v1/me/listings': () => ({ status: 201, body: { id: LISTING } }),
    [`PATCH /v1/me/listings/${LISTING}`]: () => ({ status: 200, body: { id: LISTING } }),
    [`POST /v1/me/listings/${LISTING}/photos/upload-url`]: () =>
      ticket(`uploads/listings/${LISTING}/p.jpg`),
    [`POST /v1/me/listings/${LISTING}/photos`]: () => ({
      status: 202,
      body: { photo: { id: 'P1', status: 'PROCESSING' }, status: 'PROCESSING' },
    }),
    [`PUT /v1/me/listings/${LISTING}/photos/order`]: () => ({ status: 204 }),
    [`GET /v1/me/listings/${LISTING}`]: () => {
      polls += 1;
      return {
        status: 200,
        body: {
          id: LISTING,
          photos: [{ id: 'P1', status: polls > 1 ? 'READY' : 'PROCESSING', failReason: null }],
        },
      };
    },
    'GET /v1/places': (call) => ({
      status: 200,
      body: call.url.includes('parent=') ? [DISTRICT] : [PROVINCE],
    }),
    [`POST /v1/me/listings/${LISTING}/publish`]: () => ({
      status: 200,
      body: { id: LISTING, status: 'ACTIVE' },
    }),
    ...overrides,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  clearCategoryCache();
  clearPlaceCache();
  jest.mocked(useLocalSearchParams).mockReturnValue({ source: 'library' });
});

describe('Ekle sekmesi', () => {
  it('oturum yoksa girişe yönlendirir', async () => {
    const { fetch } = fakeFetch({});
    await renderApp(<PostTab />, { tokens: memoryTokens(), fetch });
    await userEvent.setup().press(await screen.findByTestId('post-login'));
    expect(router.push).toHaveBeenCalledWith('/login');
  });

  it('telefonu doğrulanmamış kullanıcıya doğrulama adımını gösterir', async () => {
    const { fetch } = fakeFetch({ 'GET /v1/me': () => ({ status: 200, body: ME }) });
    await renderApp(<PostTab />, { tokens: memoryTokens(SESSION), fetch });
    expect(await screen.findByTestId('post-phone-required')).toBeOnTheScreen();
    expect(screen.queryByTestId('post-camera')).not.toBeOnTheScreen();
    await userEvent.setup().press(screen.getByTestId('post-verify-phone'));
    expect(router.push).toHaveBeenCalledWith('/phone');
  });

  it('doğrulanmış kullanıcı kamera veya galeriyle akışı açar', async () => {
    const { fetch } = fakeFetch({ 'GET /v1/me': () => ({ status: 200, body: VERIFIED }) });
    const user = userEvent.setup();
    await renderApp(<PostTab />, { tokens: memoryTokens(SESSION), fetch });
    await user.press(await screen.findByTestId('post-camera'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/sell', params: { source: 'camera' } });
    await user.press(screen.getByTestId('post-library'));
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: '/sell',
      params: { source: 'library' },
    });
  });
});

/** Galeriden gelen fotoğrafla ayrıntılar adımına geçer. */
async function toDetails() {
  const user = userEvent.setup();
  expect(await screen.findByTestId('sell-photo-0')).toBeOnTheScreen();
  await user.press(screen.getByTestId('sell-next'));
  expect(await screen.findByTestId('sell-step-details')).toBeOnTheScreen();
  return user;
}

describe('Hızlı ilan', () => {
  it('kategori seçicide yalnızca mağaza kategorileri yok', async () => {
    const { fetch } = sellRoutes();
    await renderApp(<SellScreen />, { tokens: memoryTokens(SESSION), fetch });
    const user = await toDetails();
    await user.press(screen.getByTestId('sell-choose-category'));
    // Başlıktan gelen arama silinince ağaç görünür.
    await fireEvent.changeText(await screen.findByTestId('category-search'), '');
    expect(await screen.findByRole('button', { name: 'Moda' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Kozmetik' })).toBeNull();
  });

  it('fotoğraftan yayına: öneri, alanlar, fiyat, konum, işlenme beklemesi', async () => {
    const { fetch, calls } = sellRoutes();
    await renderApp(<SellScreen />, { tokens: memoryTokens(SESSION), fetch });
    const user = await toDetails();

    // Öneri başlığı doldurur; önerilen kategori seçilince alanları gelir.
    await waitFor(() =>
      expect(screen.getByTestId('sell-title').props.value).toBe('Spor ayakkabı 42 numara'),
    );
    await user.press(await screen.findByTestId(`sell-suggested-${SHOES}`));
    expect(await screen.findByTestId('sell-category')).toHaveTextContent('Moda › Ayakkabı');
    await user.press(await screen.findByTestId('sell-attr-size-42'));
    await fireEvent.changeText(
      screen.getByTestId('sell-description'),
      'Bir kez giyildi, kutusuyla birlikte.',
    );
    await user.press(screen.getByTestId('sell-next'));

    expect(await screen.findByTestId('sell-step-price')).toBeOnTheScreen();
    const created = calls.find((c) => c.method === 'POST' && c.url === '/v1/me/listings');
    expect(created?.body).toMatchObject({
      categoryId: SHOES,
      title: 'Spor ayakkabı 42 numara',
      description: 'Bir kez giyildi, kutusuyla birlikte.',
      attributes: { size: '42' },
    });
    // Taslak açılınca fotoğraf arka planda yüklenir.
    await waitFor(() =>
      expect(
        calls.some((c) => c.method === 'POST' && c.url === `/v1/me/listings/${LISTING}/photos`),
      ).toBe(true),
    );

    await fireEvent.changeText(screen.getByTestId('sell-price'), '1.250');
    await user.press(screen.getByTestId('sell-delivery-SHIPPING'));
    expect(screen.queryByTestId('sell-earnings')).not.toBeOnTheScreen();
    await fireEvent(screen.getByTestId('sell-safe-payment'), 'valueChange', true);
    expect(await screen.findByTestId('sell-earnings')).toHaveTextContent(/1\.250,00/);
    await user.press(screen.getByTestId('sell-next'));

    expect(await screen.findByTestId('sell-step-location')).toBeOnTheScreen();
    const priced = calls.find((c) => c.method === 'PATCH');
    expect(priced?.body).toMatchObject({
      priceMinor: 125_000,
      delivery: ['SHIPPING'],
      safePayment: true,
    });
    await user.press(await screen.findByTestId('place-34'));
    await user.press(await screen.findByTestId('place-3401'));
    expect(screen.getByTestId('sell-place')).toHaveTextContent('Kadıköy, İstanbul');
    await user.press(screen.getByTestId('sell-next'));

    expect(await screen.findByTestId('sell-preview-price')).toBeOnTheScreen();
    expect(calls.filter((c) => c.method === 'PATCH').at(-1)?.body).toMatchObject({
      placeId: DISTRICT.id,
    });
    await user.press(screen.getByTestId('sell-publish'));

    expect(await screen.findByTestId('sell-success', {}, { timeout: 5000 })).toBeOnTheScreen();
    expect(calls.find((c) => c.url.endsWith('/photos/order'))?.body).toEqual({ ids: ['P1'] });
    expect(
      calls.filter((c) => c.method === 'GET' && c.url === `/v1/me/listings/${LISTING}`).length,
    ).toBe(2);
    await user.press(screen.getByTestId('sell-view'));
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/listing/[id]',
      params: { id: LISTING },
    });
  }, 15_000);

  it('eksik alanları istemcide gösterir, sunucuya gitmez', async () => {
    const { fetch, calls } = sellRoutes({
      'POST /v1/listing-suggestions': () => ({
        status: 200,
        body: { categories: [], title: null },
      }),
    });
    await renderApp(<SellScreen />, { tokens: memoryTokens(SESSION), fetch });
    const user = await toDetails();
    await fireEvent.changeText(screen.getByTestId('sell-title'), 'Kısa');
    await user.press(screen.getByTestId('sell-next'));

    expect(await screen.findByText('Başlık 10–100 karakter olmalı.')).toBeOnTheScreen();
    expect(screen.getByText('Bir kategori seç.')).toBeOnTheScreen();
    expect(screen.getByText('Açıklama 20–5000 karakter olmalı.')).toBeOnTheScreen();
    expect(calls.some((c) => c.url === '/v1/me/listings')).toBe(false);
  });

  it('yayında API alan hatası ilgili adıma döner', async () => {
    const { fetch } = sellRoutes({
      [`GET /v1/me/listings/${LISTING}`]: () => ({
        status: 200,
        body: { id: LISTING, photos: [{ id: 'P1', status: 'READY', failReason: null }] },
      }),
      [`POST /v1/me/listings/${LISTING}/publish`]: () => ({
        status: 422,
        body: {
          code: 'common.errors.validation',
          message: 'Gönderilen bilgiler geçersiz.',
          fields: [{ field: 'description', code: 'too_small' }],
        },
      }),
    });
    await renderApp(<SellScreen />, { tokens: memoryTokens(SESSION), fetch });
    const user = await toDetails();
    await user.press(await screen.findByTestId(`sell-suggested-${SHOES}`));
    await user.press(await screen.findByTestId('sell-attr-size-43'));
    await fireEvent.changeText(
      screen.getByTestId('sell-description'),
      'Bir kez giyildi, kutusuyla birlikte.',
    );
    await user.press(screen.getByTestId('sell-next'));
    await fireEvent.changeText(await screen.findByTestId('sell-price'), '900');
    await user.press(screen.getByTestId('sell-delivery-PICKUP'));
    await user.press(screen.getByTestId('sell-next'));
    await user.press(await screen.findByTestId('place-34'));
    await user.press(await screen.findByTestId('place-3401'));
    await user.press(screen.getByTestId('sell-next'));
    await user.press(await screen.findByTestId('sell-publish'));

    expect(await screen.findByTestId('sell-step-details')).toBeOnTheScreen();
    expect(screen.getByText('Bu alan çok kısa.')).toBeOnTheScreen();
    expect(screen.queryByTestId('sell-success')).not.toBeOnTheScreen();
  }, 15_000);

  it('dijital kategoride taslak açılıp sitede tamamlanır', async () => {
    const { fetch, calls } = sellRoutes();
    await renderApp(<SellScreen />, { tokens: memoryTokens(SESSION), fetch });
    const user = await toDetails();
    await user.press(await screen.findByTestId(`sell-suggested-${EPIN}`));

    expect(await screen.findByTestId('sell-web-only')).toBeOnTheScreen();
    expect(screen.queryByTestId('sell-next')).not.toBeOnTheScreen();
    await user.press(screen.getByTestId('sell-continue-web'));

    await waitFor(() => expect(openBrowserAsync).toHaveBeenCalled());
    expect(calls.find((c) => c.url === '/v1/me/listings')?.body).toEqual({
      categoryId: EPIN,
      title: 'Spor ayakkabı 42 numara',
    });
    expect(jest.mocked(openBrowserAsync).mock.calls[0]![0]).toBe(
      `http://tr.localhost:3000/tr/ilan-ver/${LISTING}`,
    );
  });

  it('kapatırken emin olmak ister; boşsa doğrudan kapanır', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({});
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { fetch } = sellRoutes();
    const user = userEvent.setup();
    await renderApp(<SellScreen />, { tokens: memoryTokens(SESSION), fetch });

    await user.press(await screen.findByTestId('sell-close'));
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(alert).not.toHaveBeenCalled();

    await user.press(screen.getByTestId('sell-add-library'));
    expect(await screen.findByTestId('sell-photo-0')).toBeOnTheScreen();
    await user.press(screen.getByTestId('sell-close'));
    expect(alert).toHaveBeenCalledTimes(1);
    expect(router.back).toHaveBeenCalledTimes(1);
  });
});

/** Sunucudaki eksiksiz taslak (İlanlarım → Düzenle). */
const OWN = {
  id: LISTING,
  status: 'DRAFT',
  title: 'Spor ayakkabı 42 numara',
  description: 'Bir kez giyildi, kutusuyla birlikte.',
  category: {
    id: SHOES,
    listingType: 'PHYSICAL',
    path: [
      { id: TREE[0]!.id, key: 'fashion', name: 'Moda' },
      { id: SHOES, key: 'shoes', name: 'Ayakkabı' },
    ],
  },
  values: { size: '42' },
  priceMinor: 125_000,
  depositMinor: null,
  negotiable: false,
  swap: false,
  delivery: ['SHIPPING'],
  safePayment: false,
  parcelSize: 'M',
  shippingPayer: 'BUYER',
  placeId: DISTRICT.id,
  location: { path: [PROVINCE, DISTRICT], neighborhood: null },
  photos: [
    {
      id: 'P1',
      status: 'READY',
      failReason: null,
      thumb: 'https://cdn.test/p1-t',
      medium: 'https://cdn.test/p1-m',
      width: 800,
      height: 600,
    },
    { id: 'P9', status: 'FAILED', failReason: 'unreadable' },
  ],
};

describe('Taslağa devam', () => {
  it('sunucudaki taslak ön izlemede açılır; işlenemeyen fotoğraf silinir; yayınlanır', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ draft: LISTING });
    testFiles.write('argus-sell-TR.json', JSON.stringify({ version: 1, draft: { title: 'Eski' } }));
    const { fetch, calls } = sellRoutes({
      [`GET /v1/me/listings/${LISTING}`]: () => ({ status: 200, body: OWN }),
      [`DELETE /v1/me/listings/${LISTING}/photos/P9`]: () => ({ status: 204 }),
    });
    const user = userEvent.setup();
    await renderApp(<SellScreen />, { tokens: memoryTokens(SESSION), fetch });

    expect(await screen.findByTestId('sell-preview-price')).toHaveTextContent(/1\.250/);
    expect(
      calls.some((c) => c.method === 'DELETE' && c.url === `/v1/me/listings/${LISTING}/photos/P9`),
    ).toBe(true);
    // Sunucudaki taslak cihazdaki eski kopyanın yerini alır.
    await waitFor(() =>
      expect(JSON.parse(testFiles.read('argus-sell-TR.json')!).draft.listingId).toBe(LISTING),
    );

    await user.press(screen.getByTestId('sell-publish'));
    expect(await screen.findByTestId('sell-success', {}, { timeout: 5000 })).toBeOnTheScreen();
    expect(calls.find((c) => c.url.endsWith('/photos/order'))?.body).toEqual({ ids: ['P1'] });
    expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/photos'))).toBe(false);
    // Yayınlanan ilanın cihaz kopyası silinir.
    await waitFor(() => expect(testFiles.read('argus-sell-TR.json')).toBeNull());
  }, 15_000);

  it('taslak açılamazsa hata gösterilir', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ draft: LISTING });
    const { fetch } = sellRoutes({
      [`GET /v1/me/listings/${LISTING}`]: () => ({
        status: 404,
        body: { code: 'common.errors.notFound', message: 'İlan bulunamadı.' },
      }),
    });
    await renderApp(<SellScreen />, { tokens: memoryTokens(SESSION), fetch });
    expect(await screen.findByTestId('sell-message')).toHaveTextContent('İlan bulunamadı.');
  });

  it('yarım taslak her değişiklikte cihaza yazılır', async () => {
    const { fetch } = sellRoutes();
    await renderApp(<SellScreen />, { tokens: memoryTokens(SESSION), fetch });
    await toDetails();
    await waitFor(() =>
      expect(screen.getByTestId('sell-title').props.value).toBe('Spor ayakkabı 42 numara'),
    );
    await waitFor(() =>
      expect(JSON.parse(testFiles.read('argus-sell-TR.json')!)).toMatchObject({
        version: 1,
        step: 'details',
        draft: {
          title: 'Spor ayakkabı 42 numara',
          photos: [{ uri: 'file:///library/1.heic.jpg' }],
        },
      }),
    );
  });

  it('cihazdaki yarım taslak sorulur: devam edilince geri gelir', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    jest.mocked(useLocalSearchParams).mockReturnValue({});
    testFiles.write(
      'argus-sell-TR.json',
      JSON.stringify({
        version: 1,
        step: 'details',
        uploaded: {},
        draft: {
          title: 'Spor ayakkabı 42 numara',
          photos: [
            { id: 'a', uri: 'file:///library/1.heic.jpg', width: 10, height: 10 },
            { id: 'b', uri: 'file:///cache/gone.jpg', width: 10, height: 10 },
          ],
        },
      }),
    );
    testFiles.missing('file:///cache/gone.jpg');
    const { fetch } = sellRoutes();
    await renderApp(<SellScreen />, { tokens: memoryTokens(SESSION), fetch });
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    expect(alert.mock.calls[0]![1]).toContain('Spor ayakkabı 42 numara');
    const buttons = alert.mock.calls[0]![2]!;
    await act(async () => buttons.find((b) => b.style !== 'destructive')!.onPress!());
    expect(await screen.findByTestId('sell-step-details')).toBeOnTheScreen();
    expect(screen.getByTestId('sell-title').props.value).toBe('Spor ayakkabı 42 numara');
    await userEvent.setup().press(screen.getByTestId('sell-back'));
    expect(await screen.findByTestId('sell-photo-0')).toBeOnTheScreen();
    // Dosyası silinen fotoğraf bırakılır.
    expect(screen.queryByTestId('sell-photo-1')).not.toBeOnTheScreen();
  });

  it('yeni ilan seçilirse cihazdaki taslak silinir ve kaynak açılır', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    testFiles.write(
      'argus-sell-TR.json',
      JSON.stringify({ version: 1, draft: { title: 'Eski bisiklet' }, step: 'details' }),
    );
    const { fetch } = sellRoutes();
    await renderApp(<SellScreen />, { tokens: memoryTokens(SESSION), fetch });
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('sell-photo-0')).not.toBeOnTheScreen();
    const buttons = alert.mock.calls[0]![2]!;
    await act(async () => buttons.find((b) => b.style === 'destructive')!.onPress!());
    expect(await screen.findByTestId('sell-photo-0')).toBeOnTheScreen();
    expect(screen.getByTestId('sell-step-photos')).toBeOnTheScreen();
    await waitFor(() =>
      expect(JSON.parse(testFiles.read('argus-sell-TR.json')!).draft.title).not.toBe(
        'Eski bisiklet',
      ),
    );
  });

  it('kapatırken "taslağı sil" cihazdaki kopyayı siler', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { fetch } = sellRoutes();
    const user = userEvent.setup();
    await renderApp(<SellScreen />, { tokens: memoryTokens(SESSION), fetch });
    expect(await screen.findByTestId('sell-photo-0')).toBeOnTheScreen();
    await waitFor(() => expect(testFiles.read('argus-sell-TR.json')).not.toBeNull());

    await user.press(screen.getByTestId('sell-close'));
    expect(alert.mock.calls[0]![1]).toMatch(/bu cihazda saklanır/);
    const buttons = alert.mock.calls[0]![2]!;
    await act(async () => buttons.find((b) => b.style === 'destructive')!.onPress!());
    expect(router.back).toHaveBeenCalled();
    expect(testFiles.read('argus-sell-TR.json')).toBeNull();
  });
});
