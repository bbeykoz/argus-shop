import { act, screen, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';
import { fakeFetch, memoryTokens, SESSION } from '../test/fakes';
import { ME, renderApp } from '../test/render';
import { useFavorites, type Favorites } from './favorites';
import { useSession, type Session } from './session';

let favorites: Favorites;
let session: Session;

function Probe({ id }: { readonly id: string }) {
  favorites = useFavorites();
  session = useSession();
  return <Text testID="fav">{`${session.status}:${String(favorites.isFavorite(id))}`}</Text>;
}

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('FavoritesProvider', () => {
  it('oturum yokken sormaz, kalpte giriş ister', async () => {
    const { fetch, calls } = fakeFetch({});
    await renderApp(<Probe id={ID(1)} />, { tokens: memoryTokens(), fetch });
    await waitFor(() => expect(screen.getByTestId('fav')).toHaveTextContent('signedOut:false'));

    await act(async () => favorites.check([ID(1)]));
    let outcome: unknown;
    await act(async () => {
      outcome = await favorites.toggle(ID(1));
    });

    expect(outcome).toBe('login');
    expect(calls).toHaveLength(0);
  });

  it('bilinmeyen kimlikleri 50lik gruplarla bir kez sorar', async () => {
    const { fetch, calls } = fakeFetch({
      'GET /v1/me': () => ({ status: 200, body: ME }),
      'GET /v1/me/favorites/ids': (call) => ({
        status: 200,
        body: { ids: call.url.includes(ID(1)) ? [ID(1)] : [] },
      }),
    });
    await renderApp(<Probe id={ID(1)} />, { tokens: memoryTokens(SESSION), fetch });
    await waitFor(() => expect(screen.getByTestId('fav')).toHaveTextContent(/^signedIn/));

    const ids = Array.from({ length: 51 }, (_, i) => ID(i + 1));
    await act(async () => favorites.check(ids));
    await waitFor(() => expect(screen.getByTestId('fav')).toHaveTextContent('signedIn:true'));
    await act(async () => favorites.check(ids));

    const asked = calls.filter((c) => c.url.startsWith('/v1/me/favorites/ids'));
    expect(asked).toHaveLength(2);
    expect(new URL(`https://x${asked[0]?.url}`).searchParams.get('ids')?.split(',')).toHaveLength(
      50,
    );
  });

  it('kalbi iyimser değiştirir, API reddederse geri alır', async () => {
    let fail = false;
    const { fetch, calls } = fakeFetch({
      'GET /v1/me': () => ({ status: 200, body: ME }),
      [`PUT /v1/me/favorites/${ID(7)}`]: () => (fail ? { status: 500 } : { status: 200, body: {} }),
      [`DELETE /v1/me/favorites/${ID(7)}`]: () => ({ status: 204 }),
    });
    await renderApp(<Probe id={ID(7)} />, { tokens: memoryTokens(SESSION), fetch });
    await waitFor(() => expect(screen.getByTestId('fav')).toHaveTextContent(/^signedIn/));

    await act(async () => {
      expect(await favorites.toggle(ID(7))).toBe('added');
    });
    expect(screen.getByTestId('fav')).toHaveTextContent('signedIn:true');
    await act(async () => {
      expect(await favorites.toggle(ID(7))).toBe('removed');
    });
    expect(screen.getByTestId('fav')).toHaveTextContent('signedIn:false');

    fail = true;
    await act(async () => {
      expect(await favorites.toggle(ID(7))).toBe('failed');
    });
    expect(screen.getByTestId('fav')).toHaveTextContent('signedIn:false');
    expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(2);
  });

  it('bilinen favorileri hatırlar ve çıkışta unutur', async () => {
    const { fetch } = fakeFetch({
      'GET /v1/me': () => ({ status: 200, body: ME }),
      'POST /v1/auth/logout': () => ({ status: 204 }),
    });
    await renderApp(<Probe id={ID(3)} />, { tokens: memoryTokens(SESSION), fetch });
    await waitFor(() => expect(screen.getByTestId('fav')).toHaveTextContent(/^signedIn/));

    await act(async () => favorites.remember([ID(3)]));
    expect(screen.getByTestId('fav')).toHaveTextContent('signedIn:true');

    await act(async () => {
      await session.logout();
    });
    expect(screen.getByTestId('fav')).toHaveTextContent('signedOut:false');
  });
});
