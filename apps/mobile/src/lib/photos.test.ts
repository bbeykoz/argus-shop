import { uploadAsync } from 'expo-file-system/legacy';
import { ImageManipulator } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { fakeFetch, memoryTokens } from '../test/fakes';
import { createApiClient } from './api/client';
import {
  photoSources,
  pickPhotos,
  prepareImage,
  requestSuggestion,
  uploadListingPhoto,
} from './photos';

function api(fetch: typeof globalThis.fetch) {
  return createApiClient({
    baseUrl: 'https://api.test',
    tokens: memoryTokens({
      accessToken: 'a',
      refreshToken: 'r',
      refreshTokenExpiresAt: '2099-01-01T00:00:00.000Z',
    }),
    context: () => ({ market: 'TR', locale: 'tr', deviceId: 'device-0123456789abcdef' }),
    unavailableMessage: () => 'yok',
    fetchImpl: fetch,
  });
}

const ticket = (key: string) => ({
  status: 200,
  body: {
    key,
    uploadUrl: `https://s3.test/${key}`,
    headers: { 'Content-Type': 'image/jpeg', 'Content-Length': '123456' },
    expiresIn: 600,
  },
});

beforeEach(() => jest.clearAllMocks());

describe('prepareImage', () => {
  it('JPEG olarak, uzun kenar sınırıyla kaydeder', async () => {
    await expect(prepareImage('file:///a.heic')).resolves.toMatchObject({
      uri: 'file:///a.heic.jpg',
      width: 2048,
      height: 1536,
    });
    expect(ImageManipulator.manipulate).toHaveBeenCalledWith('file:///a.heic', {
      maxWidth: 2048,
      maxHeight: 2048,
    });
  });
});

describe('pickPhotos', () => {
  it('kamera izni dokununca istenir; reddedilirse bildirir', async () => {
    await expect(pickPhotos('camera', 5)).resolves.toMatchObject({ status: 'ok' });
    jest
      .mocked(ImagePicker.requestCameraPermissionsAsync)
      .mockResolvedValueOnce({ granted: false, canAskAgain: false } as never);
    await expect(pickPhotos('camera', 5)).resolves.toEqual({
      status: 'denied',
      canAskAgain: false,
    });
  });

  it('galeriden en çok kalan kadar seçer; vazgeçme ve hata', async () => {
    jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///1' }, { uri: 'file:///2' }, { uri: 'file:///3' }],
    } as never);
    const result = await pickPhotos('library', 2);
    expect(result).toMatchObject({ status: 'ok' });
    expect((result as unknown as { photos: unknown[] }).photos).toHaveLength(2);
    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({ selectionLimit: 2, allowsMultipleSelection: true }),
    );
    expect(ImagePicker.requestCameraPermissionsAsync).not.toHaveBeenCalled();

    jest
      .mocked(ImagePicker.launchImageLibraryAsync)
      .mockResolvedValueOnce({ canceled: true } as never);
    await expect(pickPhotos('library', 2)).resolves.toEqual({ status: 'cancelled' });
    jest.mocked(ImagePicker.launchImageLibraryAsync).mockRejectedValueOnce(new Error('x'));
    await expect(pickPhotos('library', 2)).resolves.toEqual({ status: 'failed' });
  });
});

describe('uploadListingPhoto', () => {
  const photo = { id: 'l1', uri: 'file:///p.jpg', width: 1, height: 1 };

  it('adres alır, depoya yükler, ilana bağlar', async () => {
    const { fetch, calls } = fakeFetch({
      'POST /v1/me/listings/L/photos/upload-url': () => ticket('uploads/listings/tr/L/k'),
      'POST /v1/me/listings/L/photos': () => ({
        status: 202,
        body: { photo: { id: 'P1', status: 'PROCESSING', failReason: null } },
      }),
    });
    const result = await uploadListingPhoto(api(fetch), 'L', photo, 'olmadı');
    expect(result).toMatchObject({ ok: true, data: { photo: { id: 'P1' } } });
    expect(calls[0]!.body).toEqual({ contentType: 'image/jpeg', size: 123_456 });
    expect(calls[1]!.body).toEqual({ key: 'uploads/listings/tr/L/k' });
    expect(uploadAsync).toHaveBeenCalledWith(
      'https://s3.test/uploads/listings/tr/L/k',
      'file:///p.jpg',
      expect.objectContaining({ httpMethod: 'PUT', headers: { 'Content-Type': 'image/jpeg' } }),
    );
  });

  it('depo reddederse bağlamaz', async () => {
    jest.mocked(uploadAsync).mockResolvedValueOnce({ status: 403 } as never);
    const { fetch, calls } = fakeFetch({
      'POST /v1/me/listings/L/photos/upload-url': () => ticket('k'),
    });
    await expect(uploadListingPhoto(api(fetch), 'L', photo, 'olmadı')).resolves.toMatchObject({
      ok: false,
      error: { message: 'olmadı' },
    });
    expect(calls).toHaveLength(1);
    jest.mocked(uploadAsync).mockRejectedValueOnce(new Error('ağ'));
    await expect(uploadListingPhoto(api(fetch), 'L', photo, 'olmadı')).resolves.toMatchObject({
      ok: false,
    });
  });

  it('adres alınamazsa API hatası döner', async () => {
    const { fetch } = fakeFetch({});
    await expect(uploadListingPhoto(api(fetch), 'L', photo, 'x')).resolves.toMatchObject({
      ok: false,
      error: { status: 404 },
    });
  });
});

describe('requestSuggestion', () => {
  it('küçük kopyayı yükleyip öneriyi döner', async () => {
    const suggestion = {
      categories: [{ id: 'c', name: 'Ayakkabı', parents: [], listingType: 'PHYSICAL' }],
      title: 'Nike',
    };
    const { fetch, calls } = fakeFetch({
      'POST /v1/listing-suggestions/upload-url': () => ticket('uploads/suggestions/tr/u/k'),
      'POST /v1/listing-suggestions': () => ({ status: 200, body: suggestion }),
    });
    await expect(requestSuggestion(api(fetch), 'file:///a.heic')).resolves.toEqual(suggestion);
    expect(ImageManipulator.manipulate).toHaveBeenCalledWith('file:///a.heic', {
      maxWidth: 1024,
      maxHeight: 1024,
    });
    expect(calls.at(-1)!.body).toEqual({ key: 'uploads/suggestions/tr/u/k' });
  });

  it('bir adım olmazsa boş öneri döner', async () => {
    const empty = { categories: [], title: null };
    const limited = fakeFetch({
      'POST /v1/listing-suggestions/upload-url': () => ticket('k'),
      'POST /v1/listing-suggestions': () => ({ status: 429, body: { code: 'x', message: 'y' } }),
    });
    await expect(requestSuggestion(api(limited.fetch), 'file:///a')).resolves.toEqual(empty);
    await expect(requestSuggestion(api(fakeFetch({}).fetch), 'file:///a')).resolves.toEqual(empty);
    jest.mocked(ImageManipulator.manipulate).mockImplementationOnce(() => {
      throw new Error('bozuk');
    });
    await expect(requestSuggestion(api(limited.fetch), 'file:///a')).resolves.toEqual(empty);
  });
});

describe('photoSources', () => {
  it('üç boyut, oran korunur, küçük fotoğraf büyütülmez', () => {
    const photo = { thumb: 't', medium: 'm', large: 'l', width: 2000, height: 1500 };
    expect(photoSources(photo)).toEqual([
      { uri: 't', width: 320, height: 240 },
      { uri: 'm', width: 800, height: 600 },
      { uri: 'l', width: 1600, height: 1200 },
    ]);
    const small = { ...photo, width: 600, height: 900 };
    expect(photoSources(small).map((s) => [s.width, s.height])).toEqual([
      [213, 320],
      [533, 800],
      [600, 900],
    ]);
  });
});
