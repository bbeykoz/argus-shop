import { act, fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { Alert } from 'react-native';
import MessagesTab from '../../app/(tabs)/messages';
import ConversationScreen from '../../app/conversation/[id]';
import ListingScreen from '../../app/listing/[id]';
import type { PublicListing } from '../../lib/api/listing-types';
import type {
  ConversationDetail,
  ConversationSummary,
  MessageView,
  OfferView,
} from '../../lib/api/messaging-types';
import { card } from '../cards';
import { lastSocket, sockets } from '../fake-socket';
import { fakeFetch, memoryTokens, SESSION, type FakeRoute } from '../fakes';
import { ME, renderApp } from '../render';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
  Stack: { Screen: () => null },
}));

const VERIFIED = { ...ME, id: 'tr_me', phoneVerified: true, kycLevel: 1 };
const CONV = 'tr_c1';
const COUNTERPART = {
  id: 'tr_u2',
  market: 'TR' as const,
  displayName: 'Mehmet',
  avatarUrl: null,
  available: true,
};

function summary(n: number, overrides: Partial<ConversationSummary> = {}): ConversationSummary {
  return {
    id: `tr_c${n}`,
    market: 'TR',
    side: 'BUYER',
    listing: { ...card(n), market: 'TR' },
    counterpart: COUNTERPART,
    lastMessageAt: '2026-12-19T10:00:00.000Z',
    lastKind: 'TEXT',
    lastPreview: `Son ileti ${n}`,
    lastFromMe: false,
    unread: 0,
    ...overrides,
  };
}

const DETAIL: ConversationDetail = {
  ...summary(1),
  blockedByMe: false,
  blockedByThem: false,
  readByThemAt: null,
  offersEnabled: true,
};

function message(n: number, overrides: Partial<MessageView> = {}): MessageView {
  return {
    id: `m${n}`,
    kind: 'TEXT',
    side: 'BUYER',
    fromMe: true,
    body: `İleti ${n}`,
    offer: null,
    systemCode: null,
    warnings: [],
    photo: null,
    redacted: false,
    createdAt: `2026-12-19T10:0${n}:00.000Z`,
    ...overrides,
  };
}

function offer(overrides: Partial<OfferView> = {}): OfferView {
  return {
    id: 'tr_o1',
    side: 'SELLER',
    fromMe: false,
    amount: { amountMinor: 800_00, currency: 'TRY' },
    status: 'PENDING',
    expiresAt: '2026-12-21T10:00:00.000Z',
    canRespond: true,
    ...overrides,
  };
}

const TICKET: FakeRoute = () => ({
  status: 201,
  body: { ticket: `t${sockets.length}`, expiresIn: 60, path: '/v1/realtime/socket' },
});

/** Sohbet ekranının uçları; testler bazılarını değiştirir. */
function chatRoutes(overrides: Record<string, FakeRoute> = {}) {
  return fakeFetch({
    'GET /v1/me': () => ({ status: 200, body: VERIFIED }),
    'POST /v1/realtime/tickets': TICKET,
    'GET /v1/conversations/unread': () => ({ status: 200, body: { conversations: 1 } }),
    [`GET /v1/conversations/${CONV}`]: () => ({ status: 200, body: DETAIL }),
    [`GET /v1/conversations/${CONV}/messages`]: () => ({
      status: 200,
      body: {
        items: [message(1, { fromMe: false, side: 'SELLER', warnings: ['iban'] }), message(2)],
        nextBefore: null,
      },
    }),
    [`POST /v1/conversations/${CONV}/read`]: () => ({ status: 204 }),
    [`POST /v1/conversations/${CONV}/messages`]: (call) => ({
      status: 201,
      body: message(5, { body: (call.body as { text: string }).text }),
    }),
    ...overrides,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  sockets.length = 0;
  jest.mocked(useLocalSearchParams).mockReturnValue({ id: CONV });
});

describe('Mesajlar sekmesi', () => {
  it('oturum yoksa girişe yönlendirir', async () => {
    await renderApp(<MessagesTab />, { tokens: memoryTokens(), fetch: fakeFetch({}).fetch });
    await userEvent.setup().press(await screen.findByTestId('messages-login'));
    expect(router.push).toHaveBeenCalledWith('/login');
  });

  it('sohbetleri, okunmamışı ve son ileti özetini gösterir; sayfalar ve sohbeti açar', async () => {
    const { fetch, calls } = fakeFetch({
      'GET /v1/me': () => ({ status: 200, body: VERIFIED }),
      'GET /v1/conversations': (call) =>
        call.url.includes('cursor=c2')
          ? { status: 200, body: { items: [summary(3)], nextCursor: null } }
          : {
              status: 200,
              body: {
                items: [
                  summary(1, { unread: 2, lastKind: 'PHOTO' }),
                  summary(2, {
                    lastFromMe: true,
                    lastPreview: 'Tamam',
                    listing: { ...card(2), market: 'BG' },
                  }),
                ],
                nextCursor: 'c2',
              },
            },
    });
    await renderApp(<MessagesTab />, { tokens: memoryTokens(SESSION), fetch });

    const first = await screen.findByTestId('conversation-tr_c1');
    expect(first).toHaveTextContent(/Mehmet/);
    expect(first).toHaveTextContent(/Fotoğraf/);
    expect(screen.getByTestId('conversation-unread-tr_c1')).toHaveTextContent('2 yeni');
    expect(screen.getByTestId('conversation-tr_c2')).toHaveTextContent(/Siz: Tamam/);
    expect(screen.getByTestId('conversation-tr_c2')).toHaveTextContent(/Başka ülkedeki ilan/);

    await fireEvent(screen.getByTestId('inbox-list'), 'endReached');
    expect(await screen.findByTestId('conversation-tr_c3')).toBeOnTheScreen();
    expect(calls.some((c) => c.url === '/v1/conversations?cursor=c2')).toBe(true);

    await userEvent.setup().press(first);
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/conversation/[id]',
      params: { id: 'tr_c1' },
    });
  });

  it('boş gelen kutusu; yeni ileti gelince liste ve rozet tazelenir', async () => {
    let items: ConversationSummary[] = [];
    const { fetch, calls } = fakeFetch({
      'GET /v1/me': () => ({ status: 200, body: VERIFIED }),
      'POST /v1/realtime/tickets': TICKET,
      'GET /v1/conversations/unread': () => ({ status: 200, body: { conversations: 0 } }),
      'GET /v1/conversations': () => ({ status: 200, body: { items, nextCursor: null } }),
    });
    await renderApp(<MessagesTab />, { tokens: memoryTokens(SESSION), fetch, realtime: true });
    expect(await screen.findByTestId('inbox-empty')).toBeOnTheScreen();

    await waitFor(() => expect(sockets).toHaveLength(1));
    const socket = lastSocket();
    expect(socket.options.path).toBe('/v1/realtime/socket');
    await act(async () => {
      expect(await socket.open()).toBe('t0');
    });
    items = [summary(1, { unread: 1 })];
    await act(async () => {
      socket.serverEmit('message:new', { conversationId: 'tr_c1', message: message(1) });
    });
    expect(await screen.findByTestId('conversation-tr_c1')).toBeOnTheScreen();
    await waitFor(() =>
      expect(calls.filter((c) => c.url === '/v1/conversations/unread').length).toBe(2),
    );
  });
});

describe('Sohbet', () => {
  it('iletileri ve uyarı bandını gösterir, okundu sayar; gönderir ve canlı ileti alır', async () => {
    const { fetch, calls } = chatRoutes();
    const user = userEvent.setup();
    await renderApp(<ConversationScreen />, {
      tokens: memoryTokens(SESSION),
      fetch,
      realtime: true,
    });

    expect(await screen.findByTestId('message-m1')).toHaveTextContent(/İleti 1/);
    expect(screen.getByTestId('warning-band')).toHaveTextContent(/IBAN/);
    expect(screen.getByTestId('conversation-listing')).toHaveTextContent(/İlan 1/);
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/read'))).toBe(true),
    );

    // Bağlanınca sohbet izlenir; onaydaki çevrimiçi bilgisi görünür.
    await waitFor(() => expect(sockets).toHaveLength(1));
    const socket = lastSocket();
    await act(async () => {
      await socket.open();
    });
    expect(socket.emitted).toContainEqual({
      event: 'conversation:watch',
      payload: { conversationId: CONV },
    });
    expect(await screen.findByTestId('conversation-presence')).toHaveTextContent('Çevrimiçi');

    // Hazır cevap ve yazılan ileti gönderilir.
    await user.press(screen.getByTestId('quick-available'));
    expect(await screen.findByTestId('message-m5')).toHaveTextContent(/hâlâ satışta mı/);
    await fireEvent.changeText(screen.getByTestId('composer-input'), 'Yarın alabilir miyim?');
    expect(socket.emitted).toContainEqual({ event: 'typing', payload: { conversationId: CONV } });
    await user.press(screen.getByTestId('composer-send'));
    await waitFor(() => expect(screen.getByTestId('composer-input').props.value).toBe(''));
    expect(
      calls.filter((c) => c.method === 'POST' && c.url === `/v1/conversations/${CONV}/messages`)
        .length,
    ).toBe(2);

    // Karşı taraf yazıyor, sonra ileti gelir: okundu yeniden sayılır; okundu bilgisi "Görüldü".
    await act(async () => {
      socket.serverEmit('typing', { conversationId: CONV });
    });
    expect(screen.getByTestId('conversation-presence')).toHaveTextContent('Yazıyor…');
    const reads = calls.filter((c) => c.url.endsWith('/read')).length;
    await act(async () => {
      socket.serverEmit('message:new', {
        conversationId: CONV,
        message: message(7, { fromMe: false, side: 'SELLER', body: 'Olur' }),
      });
      socket.serverEmit('message:new', { conversationId: 'tr_other', message: message(8) });
    });
    expect(await screen.findByTestId('message-m7')).toHaveTextContent(/Olur/);
    expect(screen.queryByTestId('message-m8')).not.toBeOnTheScreen();
    await waitFor(() =>
      expect(calls.filter((c) => c.url.endsWith('/read')).length).toBe(reads + 1),
    );
    await act(async () => {
      socket.serverEmit('conversation:read', {
        conversationId: CONV,
        by: 'them',
        at: '2026-12-19T10:09:00.000Z',
      });
    });
    expect(screen.getByTestId('message-m5')).toHaveTextContent(/Görüldü/);
  });

  it('teklif verir, gelen teklifi kabul eder; alıcı ödemeye geçer', async () => {
    let accepted = false;
    const { fetch, calls } = chatRoutes({
      [`GET /v1/conversations/${CONV}/messages`]: () => ({
        status: 200,
        body: {
          items: [
            message(1, {
              kind: 'OFFER',
              body: null,
              fromMe: false,
              side: 'SELLER',
              offer: accepted ? offer({ status: 'ACCEPTED', canRespond: false }) : offer(),
            }),
          ],
          nextBefore: null,
        },
      }),
      [`POST /v1/conversations/${CONV}/offers`]: () => ({
        status: 201,
        body: offer({ id: 'tr_o2', fromMe: true }),
      }),
      'POST /v1/offers/tr_o1/accept': () => {
        accepted = true;
        return { status: 200, body: offer({ status: 'ACCEPTED' }) };
      },
    });
    const user = userEvent.setup();
    await renderApp(<ConversationScreen />, { tokens: memoryTokens(SESSION), fetch });

    expect(await screen.findByTestId('offer-status-tr_o1')).toHaveTextContent('Yanıt bekliyor');
    await user.press(screen.getByTestId('composer-offer'));
    await fireEvent.changeText(screen.getByTestId('offer-amount'), 'abc');
    await user.press(screen.getByTestId('offer-submit'));
    expect((await screen.findAllByText('Geçerli bir tutar yaz.')).length).toBeGreaterThan(0);
    await fireEvent.changeText(screen.getByTestId('offer-amount'), '1.500');
    await user.press(screen.getByTestId('offer-submit'));
    await waitFor(() =>
      expect(calls.find((c) => c.url.endsWith('/offers'))?.body).toEqual({ amountMinor: 150_000 }),
    );

    await user.press(screen.getByTestId('offer-accept'));
    expect(await screen.findByTestId('offer-status-tr_o1')).toHaveTextContent('Kabul edildi');
    await user.press(screen.getByTestId('offer-checkout'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/checkout',
      params: { listing: card(1).id, offer: 'tr_o1' },
    });
  });

  it('fotoğraf gönderir: yükleme adresi, depo, ileti', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const { fetch, calls } = chatRoutes({
      [`POST /v1/conversations/${CONV}/photos/uploads`]: () => ({
        status: 200,
        body: { key: 'k1', uploadUrl: 'http://s3.local/k1', headers: {}, expiresIn: 300 },
      }),
      [`POST /v1/conversations/${CONV}/photos`]: () => ({
        status: 201,
        body: message(6, {
          kind: 'PHOTO',
          body: null,
          photo: { thumb: 'http://s3.local/t', full: 'http://s3.local/f' },
        }),
      }),
    });
    const user = userEvent.setup();
    await renderApp(<ConversationScreen />, { tokens: memoryTokens(SESSION), fetch });
    await user.press(await screen.findByTestId('composer-attach'));
    const buttons = alert.mock.calls[0]![2]!;
    await act(async () => {
      buttons[1]!.onPress!();
    });

    expect(await screen.findByTestId('message-photo-m6')).toBeOnTheScreen();
    expect(calls.find((c) => c.url.endsWith('/photos'))?.body).toEqual({ key: 'k1' });
    await user.press(screen.getByTestId('message-photo-m6'));
    expect(await screen.findByTestId('message-viewer-m6-image-0')).toBeOnTheScreen();
    await user.press(screen.getByTestId('message-viewer-m6-close'));
    await waitFor(() =>
      expect(screen.queryByTestId('message-viewer-m6-image-0')).not.toBeOnTheScreen(),
    );
    expect(openBrowserAsync).not.toHaveBeenCalled();
  });

  it('engeller ve şikâyet eder; engelliyken yazma alanı kapanır', async () => {
    let blocked = false;
    const alert = jest.spyOn(Alert, 'alert');
    const { fetch, calls } = chatRoutes({
      [`GET /v1/conversations/${CONV}`]: () => ({
        status: 200,
        body: { ...DETAIL, blockedByMe: blocked },
      }),
      'POST /v1/blocks': () => {
        blocked = true;
        return { status: 204 };
      },
      [`POST /v1/conversations/${CONV}/reports`]: () => ({ status: 204 }),
    });
    const user = userEvent.setup();
    await renderApp(<ConversationScreen />, { tokens: memoryTokens(SESSION), fetch });

    await user.press(await screen.findByTestId('conversation-options'));
    await user.press(screen.getByTestId('report-reason-FRAUD'));
    await fireEvent.changeText(screen.getByTestId('report-note'), 'Kapora istedi');
    await user.press(screen.getByTestId('report-send'));
    expect(await screen.findByTestId('report-result')).toHaveTextContent(/Şikâyetiniz alındı/);
    expect(calls.find((c) => c.url.endsWith('/reports'))?.body).toEqual({
      reason: 'FRAUD',
      note: 'Kapora istedi',
    });

    await user.press(screen.getByTestId('options-block'));
    const confirm = alert.mock.calls[0]![2]!;
    await act(async () => {
      confirm[1]!.onPress!();
    });
    expect(await screen.findByTestId('conversation-blocked')).toHaveTextContent(/engellediniz/);
    expect(calls.find((c) => c.url === '/v1/blocks')?.body).toEqual({ userId: 'tr_u2' });
    expect(screen.queryByTestId('composer-input')).not.toBeOnTheScreen();
  });

  it('başka market, eski iletiler, kapalı kanal ve bulunamayan sohbet', async () => {
    const { fetch, calls } = chatRoutes({
      'POST /v1/realtime/tickets': () => ({ status: 503, body: { code: 'x', message: 'yok' } }),
      [`GET /v1/conversations/${CONV}`]: () => ({
        status: 200,
        body: { ...DETAIL, offersEnabled: false },
      }),
      [`GET /v1/conversations/${CONV}/messages`]: (call) => ({
        status: 200,
        body: call.url.includes('before=b1')
          ? { items: [message(0, { body: 'En eski' })], nextBefore: null }
          : { items: [message(2)], nextBefore: 'b1' },
      }),
    });
    const user = userEvent.setup();
    const view = await renderApp(<ConversationScreen />, {
      tokens: memoryTokens(SESSION),
      fetch,
      realtime: true,
    });
    expect(await screen.findByTestId('cross-market')).toBeOnTheScreen();
    expect(screen.queryByTestId('composer-offer')).not.toBeOnTheScreen();
    expect(await screen.findByTestId('realtime-off')).toBeOnTheScreen();
    await user.press(screen.getByTestId('messages-older'));
    expect(await screen.findByTestId('message-m0')).toHaveTextContent(/En eski/);
    expect(calls.some((c) => c.url.includes('before=b1'))).toBe(true);
    await view.unmount();

    const missing = fakeFetch({
      'GET /v1/me': () => ({ status: 200, body: VERIFIED }),
      [`GET /v1/conversations/${CONV}`]: () => ({
        status: 404,
        body: { code: 'messaging.errors.conversationNotFound', message: 'yok' },
      }),
    });
    await renderApp(<ConversationScreen />, {
      tokens: memoryTokens(SESSION),
      fetch: missing.fetch,
    });
    expect(await screen.findByTestId('conversation-error')).toHaveTextContent('Sohbet bulunamadı.');
  });
});

const LISTING: PublicListing = {
  id: '00000000-0000-4000-8000-000000000009',
  slug: 'bisiklet-9',
  status: 'ACTIVE',
  title: 'Temiz bisiklet',
  description: 'Az kullanıldı.',
  originalLocale: 'tr',
  category: { id: 'c', listingType: 'PHYSICAL', path: [] },
  attributes: [],
  price: { amountMinor: 900_00, currency: 'TRY' },
  previousPrice: null,
  negotiable: false,
  swap: false,
  safePayment: true,
  deposit: null,
  location: null,
  seller: {
    id: 'tr_u2',
    displayName: 'Mehmet',
    avatarUrl: null,
    type: 'INDIVIDUAL',
    memberSince: '2025-01-10T10:00:00.000Z',
    badges: [],
  },
  photos: [],
  publishedAt: '2026-12-01T10:00:00.000Z',
};

function listingRoutes(me: unknown, overrides: Record<string, FakeRoute> = {}) {
  return fakeFetch({
    'GET /v1/me': () => ({ status: 200, body: me }),
    [`GET /v1/listings/${LISTING.id}`]: () => ({ status: 200, body: LISTING }),
    [`GET /v1/listings/${LISTING.id}/similar`]: () => ({ status: 200, body: [] }),
    ...overrides,
  });
}

describe('İlandan mesaj', () => {
  beforeEach(() => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: LISTING.id });
  });

  it('oturum yoksa girişe; telefonu doğrulanmamışsa doğrulamaya yönlendirir', async () => {
    const user = userEvent.setup();
    const first = await renderApp(<ListingScreen />, {
      tokens: memoryTokens(),
      fetch: listingRoutes(null).fetch,
    });
    await user.press(await screen.findByTestId('listing-contact'));
    expect(router.push).toHaveBeenCalledWith('/login');
    expect(screen.getByTestId('listing-open-site')).toBeOnTheScreen();
    await first.unmount();

    await renderApp(<ListingScreen />, {
      tokens: memoryTokens(SESSION),
      fetch: listingRoutes(ME).fetch,
    });
    await user.press(await screen.findByTestId('listing-contact'));
    expect(await screen.findByTestId('contact-phone-required')).toBeOnTheScreen();
    await user.press(screen.getByTestId('contact-verify-phone'));
    expect(router.push).toHaveBeenLastCalledWith('/phone');
  });

  it('ilk iletiyi gönderir ve sohbeti açar; API hatası gösterilir', async () => {
    let fail = true;
    const { fetch, calls } = listingRoutes(VERIFIED, {
      'POST /v1/conversations': () =>
        fail
          ? { status: 429, body: { code: 'x', message: 'Çok fazla yeni sohbet.' } }
          : { status: 201, body: { id: 'tr_c9' } },
    });
    const user = userEvent.setup();
    await renderApp(<ListingScreen />, { tokens: memoryTokens(SESSION), fetch });
    await user.press(await screen.findByTestId('listing-contact'));
    expect(screen.getByTestId('contact-text').props.value).toBe('Merhaba, ürün hâlâ satışta mı?');
    await user.press(screen.getByTestId('contact-quick-shipping'));
    await user.press(screen.getByTestId('contact-send'));
    expect(await screen.findByText('Çok fazla yeni sohbet.')).toBeOnTheScreen();

    fail = false;
    await user.press(screen.getByTestId('contact-send'));
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith({
        pathname: '/conversation/[id]',
        params: { id: 'tr_c9' },
      }),
    );
    expect(calls.filter((c) => c.url === '/v1/conversations').at(-1)?.body).toEqual({
      listingId: LISTING.id,
      text: 'Kargoyla gönderiyor musunuz?',
    });
  });

  it('kendi ilanında ileti düğmesi yok', async () => {
    await renderApp(<ListingScreen />, {
      tokens: memoryTokens(SESSION),
      fetch: listingRoutes({ ...VERIFIED, id: 'tr_u2' }).fetch,
    });
    expect(await screen.findByTestId('listing-open-site')).toBeOnTheScreen();
    await waitFor(() => expect(screen.queryByTestId('listing-contact')).not.toBeOnTheScreen());
  });
});

describe('İletideki bağlantılar', () => {
  const ID = '0f8a7c1e-5b6d-4e2f-9a3b-1c2d3e4f5a6b';
  const withLinks = () =>
    chatRoutes({
      [`GET /v1/conversations/${CONV}/messages`]: () => ({
        status: 200,
        body: {
          items: [
            message(1, {
              fromMe: false,
              side: 'SELLER',
              body: `Bak http://tr.localhost:3000/tr/ilan/bisiklet-${ID} ya da pay-argus.com/odeme.`,
            }),
            message(2, { body: `BG: http://bg.localhost:3000/bg/obyava/kolelo-${ID}` }),
          ],
          nextBefore: null,
        },
      }),
    });

  it('platform bağlantısı uygulamada; diğer marketin ilanı oturumluda sitede; dış bağlantı uyarıyla', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { fetch } = withLinks();
    const user = userEvent.setup();
    await renderApp(<ConversationScreen />, {
      tokens: memoryTokens(SESSION),
      fetch,
      realtime: true,
    });

    await user.press(await screen.findByTestId('message-link-m1-1'));
    expect(router.push).toHaveBeenCalledWith(`/listing/${ID}`);

    await user.press(screen.getByTestId('message-link-m1-3'));
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0]![1]).toContain('pay-argus.com');
    expect(openBrowserAsync).not.toHaveBeenCalled();
    act(() => alert.mock.calls[0]![2]!.find((b) => b.style !== 'cancel')!.onPress!());
    expect(openBrowserAsync).toHaveBeenCalledWith('https://pay-argus.com/odeme');

    // Hesabın marketi kilitli: diğer marketin ilanı sitede açılır.
    await user.press(screen.getByTestId('message-link-m2-1'));
    expect(openBrowserAsync).toHaveBeenLastCalledWith(
      `http://bg.localhost:3000/bg/obyava/kolelo-${ID}`,
    );
    expect(router.push).toHaveBeenCalledTimes(1);
  });
});
