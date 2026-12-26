import { screen, userEvent, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { ListingQuestions } from '../../components/listing-questions';
import type { PublicListing, PublicQuestion, QuestionPage } from '../../lib/api/listing-types';
import { fakeFetch, memoryTokens, SESSION, type FakeRoute } from '../fakes';
import { ME, renderApp } from '../render';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

const ID = '44444444-4444-4444-8444-444444444444';
const LISTING = { id: ID, status: 'ACTIVE', seller: { id: 'tr_s1' } } as PublicListing;
const VERIFIED = { ...ME, phoneVerified: true, kycLevel: 1 };
const question = (n: number, overrides: Partial<PublicQuestion> = {}): PublicQuestion => ({
  id: `tr_q${n}`,
  text: `Soru ${n}`,
  author: 'B*** K***',
  createdAt: '2026-12-20T10:00:00.000Z',
  answer: null,
  answeredAt: null,
  ...overrides,
});
const page = (items: PublicQuestion[], overrides: Partial<QuestionPage> = {}): QuestionPage => ({
  enabled: true,
  count: items.length,
  items,
  nextCursor: null,
  ...overrides,
});

async function open(me: unknown, body: QuestionPage, routes: Record<string, FakeRoute> = {}) {
  const fake = fakeFetch({
    [`GET /v1/listings/${ID}/questions`]: (call) =>
      call.url.includes('cursor=')
        ? { status: 200, body: page([question(9)]) }
        : { status: 200, body },
    ...(me ? { 'GET /v1/me': () => ({ status: 200, body: me }) } : {}),
    ...routes,
  });
  await renderApp(<ListingQuestions listing={LISTING} market="TR" />, {
    tokens: memoryTokens(me ? SESSION : null),
    fetch: fake.fetch,
  });
  return fake;
}

beforeEach(() => jest.clearAllMocks());

describe('Soru-Cevap', () => {
  it('soruları ve cevabı gösterir, eskileri ekler; oturum yoksa girişe götürür', async () => {
    await open(null, page([question(1, { answer: 'Evet.' })], { count: 2, nextCursor: 'tr_q1' }));
    const user = userEvent.setup();

    expect(await screen.findByText('Soru-Cevap (2)')).toBeOnTheScreen();
    expect(screen.getByText('B*** K*** · 20.12.2026')).toBeOnTheScreen();
    expect(screen.getByText('Evet.')).toBeOnTheScreen();
    expect(screen.queryByTestId('question-report-tr_q1')).not.toBeOnTheScreen();

    await user.press(screen.getByTestId('questions-more'));
    expect(await screen.findByText('Soru 9')).toBeOnTheScreen();
    expect(screen.queryByTestId('questions-more')).not.toBeOnTheScreen();

    await user.press(screen.getByTestId('question-ask'));
    expect(router.push).toHaveBeenCalledWith('/login');
  });

  it('soru gönderir: önce hata, sonra listenin başında yeni soru', async () => {
    let fail = true;
    const { calls } = await open(VERIFIED, page([]), {
      [`POST /v1/listings/${ID}/questions`]: () =>
        fail
          ? { status: 400, body: { code: 'x', message: 'Telefon paylaşılamaz' } }
          : { status: 201, body: question(5) },
    });
    const user = userEvent.setup();
    await user.press(await screen.findByTestId('question-ask'));
    await user.type(screen.getByTestId('question-text'), ' Stokta var mı? ');
    await user.press(screen.getByTestId('question-send'));
    expect(await screen.findByText('Telefon paylaşılamaz')).toBeOnTheScreen();

    fail = false;
    await user.press(screen.getByTestId('question-send'));
    expect(await screen.findByText('Soru 5')).toBeOnTheScreen();
    expect(screen.getByTestId('questions-notice')).toBeOnTheScreen();
    expect(screen.getByText('Soru-Cevap (1)')).toBeOnTheScreen();
    expect(calls.at(-1)!.body).toEqual({ text: 'Stokta var mı?' });
  });

  it('telefonu doğrulanmamış hesabı doğrulamaya götürür', async () => {
    await open(ME, page([]));
    await userEvent.setup().press(await screen.findByTestId('question-verify-phone'));
    expect(router.push).toHaveBeenCalledWith('/phone');
  });

  it('satıcı cevapsız soruyu cevaplar; soru soramaz', async () => {
    const { calls } = await open({ ...VERIFIED, id: 'tr_s1' }, page([question(1)]), {
      'POST /v1/questions/tr_q1/answer': () => ({
        status: 200,
        body: question(1, { answer: 'Var.', answeredAt: '2026-12-21T10:00:00.000Z' }),
      }),
    });
    const user = userEvent.setup();
    await user.press(await screen.findByTestId('question-reply-tr_q1'));
    expect(screen.queryByTestId('question-ask')).not.toBeOnTheScreen();
    await user.type(screen.getByTestId('question-text'), 'Var.');
    await user.press(screen.getByTestId('question-send'));

    expect(await screen.findByText('Satıcının cevabı')).toBeOnTheScreen();
    expect(screen.queryByTestId('question-reply-tr_q1')).not.toBeOnTheScreen();
    expect(calls.at(-1)!.body).toEqual({ text: 'Var.' });
  });

  it('soruyu şikâyet eder; "Diğer" açıklama ister', async () => {
    const { calls } = await open(VERIFIED, page([question(1)]), {
      'POST /v1/questions/tr_q1/report': () => ({ status: 204 }),
    });
    const user = userEvent.setup();
    await user.press(await screen.findByTestId('question-report-tr_q1'));
    await user.press(screen.getByTestId('question-report-OTHER'));
    expect(screen.getByTestId('question-report-send')).toBeDisabled();
    await user.press(screen.getByTestId('question-report-OFFENSIVE'));
    await user.press(screen.getByTestId('question-report-send'));

    expect(await screen.findByText('Şikâyetin moderatörlere iletildi.')).toBeOnTheScreen();
    expect(calls.at(-1)!.body).toEqual({ reason: 'OFFENSIVE' });
  });

  it('markette kapalıysa bölüm yok', async () => {
    const { calls } = await open(null, page([], { enabled: false }));
    await waitFor(() => expect(calls.some((c) => c.url.includes('/questions'))).toBe(true));
    expect(screen.queryByTestId('listing-questions')).not.toBeOnTheScreen();
  });
});
