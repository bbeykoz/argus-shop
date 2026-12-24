import { screen, userEvent, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import ListingScreen from '../../app/listing/[id]';
import OpenLinkScreen from '../../app/open';
import { fakeFetch, memoryTokens, SESSION } from '../fakes';
import { LISTING } from '../recent';
import { ME, renderApp, testPreferences } from '../render';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Stack: { Screen: () => null },
}));

const ID = '0f8a7c1e-5b6d-4e2f-9a3b-1c2d3e4f5a6b';
const BG_LISTING = `http://bg.localhost:3000/bg/obyava/kolelo-${ID}`;

beforeEach(() => {
  jest.clearAllMocks();
});

describe('Siteden gelen bağlantı', () => {
  it('misafirde diğer marketin ilanı: market sorulmadan değişir, ilan açılır', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ url: BG_LISTING });
    const prefs = testPreferences();
    await renderApp(<OpenLinkScreen />, {
      prefs,
      tokens: memoryTokens(),
      fetch: fakeFetch({}).fetch,
    });
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/listing/${ID}`));
    expect(prefs.chooseMarket).toHaveBeenCalledWith('BG');
    expect(openBrowserAsync).not.toHaveBeenCalled();
  });

  it('oturumluda diğer marketin ilanı sitede açılır, ana sayfaya dönülür', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ url: BG_LISTING });
    const prefs = testPreferences();
    const { fetch } = fakeFetch({ 'GET /v1/me': () => ({ status: 200, body: ME }) });
    await renderApp(<OpenLinkScreen />, { prefs, tokens: memoryTokens(SESSION), fetch });
    await waitFor(() => expect(openBrowserAsync).toHaveBeenCalledWith(BG_LISTING));
    expect(router.replace).toHaveBeenCalledWith('/');
    expect(prefs.chooseMarket).not.toHaveBeenCalled();
  });

  it('aynı marketin sayfası doğrudan açılır', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({
      url: 'http://tr.localhost:3000/tr/mesajlar/tr_c1',
    });
    await renderApp(<OpenLinkScreen />, { tokens: memoryTokens(), fetch: fakeFetch({}).fetch });
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/conversation/tr_c1'));
  });

  it('bozuk adres ana sayfaya', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ url: 'javascript:alert(1)' });
    await renderApp(<OpenLinkScreen />, { tokens: memoryTokens(), fetch: fakeFetch({}).fetch });
    await waitFor(() => expect(router.replace).toHaveBeenLastCalledWith('/'));
  });
});

describe('Tam ekran fotoğraf', () => {
  it('ilan fotoğrafına dokununca açılır, sayaç gösterir, kapanır', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: LISTING.id });
    const { fetch } = fakeFetch({
      [`GET /v1/listings/${LISTING.id}`]: () => ({
        status: 200,
        body: { ...LISTING, photos: [...LISTING.photos, { ...LISTING.photos[0]!, id: 'f2' }] },
      }),
      [`GET /v1/listings/${LISTING.id}/similar`]: () => ({ status: 200, body: [] }),
    });
    const user = userEvent.setup();
    await renderApp(<ListingScreen />, { tokens: memoryTokens(), fetch });

    await user.press(await screen.findByTestId('listing-photo-0'));
    expect(await screen.findByTestId('listing-viewer-image-0')).toBeOnTheScreen();
    expect(screen.getByTestId('listing-viewer-counter')).toHaveTextContent('1 / 2');
    await user.press(screen.getByTestId('listing-viewer-close'));
    await waitFor(() =>
      expect(screen.queryByTestId('listing-viewer-image-0')).not.toBeOnTheScreen(),
    );
  });
});
