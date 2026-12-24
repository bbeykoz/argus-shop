import { screen, userEvent, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { Alert } from 'react-native';
import MyListingsScreen from '../../app/my-listings';
import type { MyListing } from '../../lib/api/listing-types';
import { fakeFetch, memoryTokens, SESSION, type FakeRoute } from '../fakes';
import { ME, renderApp } from '../render';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
  Stack: { Screen: () => null },
}));

const DRAFT = '0193a5b2-7c1e-7f00-8a00-0000000000d1';
const ACTIVE = '0193a5b2-7c1e-7f00-8a00-0000000000d2';
const REJECTED = '0193a5b2-7c1e-7f00-8a00-0000000000d3';

const row = (id: string, patch: Partial<MyListing>): MyListing => ({
  id,
  title: 'Bisiklet',
  status: 'ACTIVE',
  price: { amountMinor: 900_00, currency: 'TRY' },
  category: { id: 'c1', name: 'Bisiklet' },
  cover: null,
  publishedAt: null,
  expiresAt: null,
  updatedAt: '2026-12-20T10:00:00.000Z',
  rejectCode: null,
  rejectReason: null,
  ...patch,
});

const ROWS = [
  row(DRAFT, { status: 'DRAFT', title: 'Yarım taslak', price: null }),
  row(ACTIVE, { status: 'ACTIVE', expiresAt: '2027-01-20T10:00:00.000Z' }),
  row(REJECTED, {
    status: 'REJECTED',
    title: 'Reddedilen',
    rejectCode: 'PROHIBITED_ITEM',
    rejectReason: 'Silah satışı yasak.',
  }),
];

function routes(overrides: Record<string, FakeRoute> = {}) {
  return fakeFetch({
    'GET /v1/me': () => ({ status: 200, body: ME }),
    'GET /v1/me/listings/counts': () => ({
      status: 200,
      body: { DRAFT: 1, ACTIVE: 1, REJECTED: 1 },
    }),
    'GET /v1/me/listings': (call) => ({
      status: 200,
      body: {
        items: call.url.includes('status=DRAFT') ? [ROWS[0]] : ROWS,
        nextCursor: null,
      },
    }),
    [`POST /v1/me/listings/${ACTIVE}/deactivate`]: () => ({ status: 200, body: { id: ACTIVE } }),
    [`DELETE /v1/me/listings/${DRAFT}`]: () => ({ status: 204 }),
    ...overrides,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('İlanlarım', () => {
  it('sekmeler sayılarla; durum süzgeci; ret nedeni', async () => {
    const { fetch, calls } = routes();
    const user = userEvent.setup();
    await renderApp(<MyListingsScreen />, { tokens: memoryTokens(SESSION), fetch });

    expect(await screen.findByTestId(`my-listing-${ACTIVE}`)).toBeOnTheScreen();
    expect(screen.getByTestId('my-listings-tab-all')).toHaveTextContent('Tümü (3)');
    expect(screen.getByTestId('my-listings-tab-DRAFT')).toHaveTextContent('Taslak (1)');
    expect(screen.queryByTestId('my-listings-tab-SOLD')).not.toBeOnTheScreen();
    expect(screen.getByTestId(`my-listing-status-${REJECTED}`)).toHaveTextContent(/Reddedildi/);
    expect(screen.getByTestId(`my-listing-reject-${REJECTED}`)).toHaveTextContent(
      /Silah satışı yasak\./,
    );
    // Yayındaki ilanın işlemleri ortak kuraldan: taslak silme yalnızca taslakta.
    expect(screen.getByTestId(`my-listing-deactivate-${ACTIVE}`)).toBeOnTheScreen();
    expect(screen.queryByTestId(`my-listing-delete-${ACTIVE}`)).not.toBeOnTheScreen();
    expect(screen.getByTestId(`my-listing-delete-${DRAFT}`)).toBeOnTheScreen();

    await user.press(screen.getByTestId('my-listings-tab-DRAFT'));
    await waitFor(() => expect(screen.queryByTestId(`my-listing-${ACTIVE}`)).not.toBeOnTheScreen());
    expect(calls.some((c) => c.url === '/v1/me/listings?status=DRAFT')).toBe(true);
  });

  it('taslak ve reddedilen formda açılır; yayındaki ilan sitede düzenlenir', async () => {
    const { fetch } = routes();
    const user = userEvent.setup();
    await renderApp(<MyListingsScreen />, { tokens: memoryTokens(SESSION), fetch });

    await user.press(await screen.findByTestId(`my-listing-edit-${DRAFT}`));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/sell', params: { draft: DRAFT } });
    await user.press(screen.getByTestId(`my-listing-publish-${REJECTED}`));
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: '/sell',
      params: { draft: REJECTED },
    });
    await user.press(screen.getByTestId(`my-listing-edit-${ACTIVE}`));
    expect(openBrowserAsync).toHaveBeenCalledWith(`http://tr.localhost:3000/tr/ilan-ver/${ACTIVE}`);
  });

  it('yayından kaldırır ve listeyi yeniler; API hatası gösterilir', async () => {
    let fail = false;
    const { fetch, calls } = routes({
      [`POST /v1/me/listings/${ACTIVE}/deactivate`]: () =>
        fail
          ? { status: 409, body: { code: 'listing.errors.invalidTransition', message: 'Olmaz.' } }
          : { status: 200, body: { id: ACTIVE } },
    });
    const user = userEvent.setup();
    await renderApp(<MyListingsScreen />, { tokens: memoryTokens(SESSION), fetch });

    await user.press(await screen.findByTestId(`my-listing-deactivate-${ACTIVE}`));
    expect(await screen.findByTestId('my-listings-feedback')).toHaveTextContent(
      'İlan yayından kaldırıldı.',
    );
    expect(calls.filter((c) => c.url === '/v1/me/listings').length).toBe(2);

    fail = true;
    await user.press(screen.getByTestId(`my-listing-deactivate-${ACTIVE}`));
    await waitFor(() =>
      expect(screen.getByTestId('my-listings-feedback')).toHaveTextContent('Olmaz.'),
    );
  });

  it('taslağı onayla siler', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { fetch, calls } = routes();
    const user = userEvent.setup();
    await renderApp(<MyListingsScreen />, { tokens: memoryTokens(SESSION), fetch });

    await user.press(await screen.findByTestId(`my-listing-delete-${DRAFT}`));
    expect(alert).toHaveBeenCalledTimes(1);
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    const buttons = alert.mock.calls[0]![2]!;
    buttons.find((b) => b.style === 'destructive')!.onPress!();
    expect(await screen.findByTestId('my-listings-feedback')).toHaveTextContent('Taslak silindi.');
    expect(calls.some((c) => c.method === 'DELETE' && c.url === `/v1/me/listings/${DRAFT}`)).toBe(
      true,
    );
  });

  it('hesap kapatılmışsa işlem gösterilmez', async () => {
    const { fetch } = routes({
      'GET /v1/me': () => ({ status: 200, body: { ...ME, status: 'BANNED' } }),
    });
    await renderApp(<MyListingsScreen />, { tokens: memoryTokens(SESSION), fetch });
    expect(await screen.findByTestId(`my-listing-${ACTIVE}`)).toBeOnTheScreen();
    await waitFor(() =>
      expect(screen.queryByTestId(`my-listing-deactivate-${ACTIVE}`)).not.toBeOnTheScreen(),
    );
  });
});
