import { act, render } from '@testing-library/react-native';
import { LISTING, memoryRecentStore } from '../test/recent';
import { testPreferences } from '../test/render';
import { PreferencesTestProvider } from './preferences';
import {
  recentCardOf,
  RecentlyViewedProvider,
  useRecentlyViewed,
  type RecentlyViewed,
} from './recently-viewed';

function Probe({ onReady }: { readonly onReady: (recent: RecentlyViewed) => void }) {
  const recent = useRecentlyViewed();
  onReady(recent);
  return null;
}

describe('son gezilenler', () => {
  it('ilanın kartı: ilk fotoğraf kapak, en alttaki iki yer', () => {
    expect(recentCardOf(LISTING)).toMatchObject({
      id: LISTING.id,
      cover: 'https://cdn.test/1t',
      place: ['Kadıköy', 'İstanbul'],
      safePayment: true,
    });
  });

  it('market başına okur ve yazar; taslak ilan kaydedilmez; temizlenir', async () => {
    const { store, data } = memoryRecentStore({
      BG: JSON.stringify([recentCardOf({ ...LISTING, title: 'BG ilanı' })]),
    });
    let recent: RecentlyViewed | undefined;
    await act(async () => {
      render(
        <PreferencesTestProvider value={testPreferences({ market: 'TR' })}>
          <RecentlyViewedProvider store={store}>
            <Probe onReady={(value) => (recent = value)} />
          </RecentlyViewedProvider>
        </PreferencesTestProvider>,
      );
    });
    expect(store.read).toHaveBeenCalledWith('TR');
    expect(recent!.items).toEqual([]);

    await act(async () => recent!.record(LISTING));
    await act(async () =>
      recent!.record({ ...LISTING, id: LISTING.id.replace(/1$/, '2'), status: 'DRAFT' }),
    );
    expect(recent!.items.map((item) => item.title)).toEqual(['Temiz bisiklet']);
    expect(JSON.parse(data.TR!)).toHaveLength(1);
    expect(data.BG).toContain('BG ilanı');

    await act(async () => recent!.clear());
    expect(recent!.items).toEqual([]);
    expect(data.TR).toBe('[]');
  });

  it('kayıtlı listeyi açılışta okur', async () => {
    const { store } = memoryRecentStore({ TR: JSON.stringify([recentCardOf(LISTING)]) });
    let recent: RecentlyViewed | undefined;
    await act(async () => {
      render(
        <PreferencesTestProvider value={testPreferences({ market: 'TR' })}>
          <RecentlyViewedProvider store={store}>
            <Probe onReady={(value) => (recent = value)} />
          </RecentlyViewedProvider>
        </PreferencesTestProvider>,
      );
    });
    expect(recent!.items.map((item) => item.id)).toEqual([LISTING.id]);
  });

  it('sağlayıcı yoksa boş liste, kayıt yapılmaz', async () => {
    let recent: RecentlyViewed | undefined;
    await act(async () => {
      render(<Probe onReady={(value) => (recent = value)} />);
    });
    recent!.record(LISTING);
    expect(recent!.items).toEqual([]);
  });
});
