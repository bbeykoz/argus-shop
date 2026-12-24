import { testFiles } from '../test/files';
import { EMPTY_DRAFT, type QuickDraft } from './quick-listing';
import { fileExists, fileSellDraftStore, parseSell, serializeSell, touched } from './sell-draft';

const photo = (n: number) => ({
  id: `p${n}`,
  uri: `file:///cache/p${n}.jpg`,
  width: 10,
  height: 10,
});
const draft = (patch: Partial<QuickDraft> = {}): QuickDraft => ({ ...EMPTY_DRAFT, ...patch });
const always = () => true;

describe('cihazdaki yarım taslak', () => {
  it('yazılan geri okunur; sürümü veya biçimi uymayan okunmaz', () => {
    const saved = {
      draft: draft({ title: 'Bisiklet', photos: [photo(1)] }),
      step: 'price' as const,
      uploaded: {},
    };
    expect(parseSell(serializeSell(saved), always)).toEqual(saved);
    expect(parseSell(null, always)).toBeNull();
    expect(parseSell('{bozuk', always)).toBeNull();
    expect(parseSell(JSON.stringify({ version: 2, draft: {} }), always)).toBeNull();
    expect(
      parseSell(JSON.stringify({ version: 1, draft: { photos: [{ id: 1 }] } }), always),
    ).toBeNull();
    // Bilinmeyen adım fotoğraf adımına döner; eksik alanlar boş taslaktan gelir.
    expect(
      parseSell(JSON.stringify({ version: 1, draft: { title: 'x' }, step: 'pay' }), always),
    ).toEqual({
      draft: draft({ title: 'x' }),
      step: 'photos',
      uploaded: {},
    });
  });

  it('dosyası silinen ve yüklenmemiş fotoğraf bırakılır; yüklenmiş olan kalır', () => {
    const raw = serializeSell({
      draft: draft({ listingId: 'L1', photos: [photo(1), photo(2), photo(3)] }),
      step: 'details',
      uploaded: { p2: 'S2' },
    });
    const parsed = parseSell(raw, (uri) => uri.endsWith('p3.jpg'));
    expect(parsed?.draft.photos.map((p) => p.id)).toEqual(['p2', 'p3']);
    expect(parsed?.uploaded).toEqual({ p2: 'S2' });
    // Sunucuda taslak yoksa yükleme kimliği anlamsızdır.
    const local = parseSell(
      serializeSell({
        draft: draft({ photos: [photo(1)] }),
        step: 'photos',
        uploaded: { p1: 'S1' },
      }),
      always,
    );
    expect(local?.uploaded).toEqual({});
  });

  it('boş taslak dokunulmamış sayılır', () => {
    expect(touched(EMPTY_DRAFT)).toBe(false);
    expect(touched(draft({ title: '  ' }))).toBe(false);
    expect(touched(draft({ title: 'Bisiklet' }))).toBe(true);
    expect(touched(draft({ photos: [photo(1)] }))).toBe(true);
    expect(touched(draft({ listingId: 'L1' }))).toBe(true);
  });

  it('market başına dosya; silinir', async () => {
    await fileSellDraftStore.write('TR', 'tr');
    await fileSellDraftStore.write('BG', 'bg');
    expect(await fileSellDraftStore.read('TR')).toBe('tr');
    expect(testFiles.read('argus-sell-BG.json')).toBe('bg');
    await fileSellDraftStore.clear('TR');
    await fileSellDraftStore.clear('TR');
    expect(await fileSellDraftStore.read('TR')).toBeNull();
    expect(await fileSellDraftStore.read('BG')).toBe('bg');
  });

  it('fotoğraf dosyası duruyor mu', () => {
    testFiles.missing('file:///cache/gone.jpg');
    expect(fileExists('file:///cache/here.jpg')).toBe(true);
    expect(fileExists('file:///cache/gone.jpg')).toBe(false);
  });
});
