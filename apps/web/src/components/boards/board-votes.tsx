'use client';

import type { FormState } from '@argus/bff';
import { IDLE } from '@argus/bff';
import { formatPrice } from '@argus/i18n/client';
import { listingSlugParam, type Locale } from '@argus/types';
import { Badge, Button, cn, Input } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useOptimistic, useRef, useState, useTransition, type ReactNode } from 'react';
import { Link, useRouter } from '../../i18n/navigation';
import {
  BOARD_CHOICES,
  initial,
  votesFor,
  type BoardChoice,
  type BoardView,
} from '../../lib/boards';
import { voteBoardAction } from '../../server/actions/boards';
import { FormAlert, useHydrated } from '../form-parts';

/** Başkalarının oyları bu aralıkla yenilenir (yalnızca sayfa görünürken). */
const REFRESH_MS = 12_000;

const ICONS: Readonly<Record<BoardChoice, ReactNode>> = {
  LOVE: (
    <path
      fill="currentColor"
      d="M12 20.5 4.6 13a5 5 0 0 1 7.1-7l.3.3.3-.3a5 5 0 0 1 7.1 7z"
      stroke="none"
    />
  ),
  MAYBE: <path d="M4 9.5c2.7-3 5.3-3 8 0s5.3 3 8 0M4 15.5c2.7-3 5.3-3 8 0s5.3 3 8 0" />,
  NO: <path d="M6 6l12 12M18 6 6 18" />,
};
const PRESSED: Readonly<Record<BoardChoice, string>> = {
  LOVE: 'aria-pressed:border-trust aria-pressed:bg-trust aria-pressed:text-trust-foreground',
  MAYBE: 'aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-accent-foreground',
  NO: 'aria-pressed:border-danger aria-pressed:bg-danger aria-pressed:text-danger-foreground',
};
const FACE: Readonly<Record<BoardChoice, string>> = {
  LOVE: 'bg-trust text-trust-foreground',
  MAYBE: 'bg-accent text-accent-foreground',
  NO: 'bg-danger text-danger-foreground',
};

function Icon({ choice, size }: { readonly choice: BoardChoice; readonly size: number }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={2.4}
      strokeLinecap="round"
    >
      {ICONS[choice]}
    </svg>
  );
}

type Votes = Readonly<Record<string, BoardChoice | undefined>>;

/**
 * Oylama kartları (ADR-0143): her ilanın altında üç düğme ve oy verenler. Üyelik gerekmez; ad ilk
 * oyda bir kez sorulur. Aynı düğmeye ikinci basış oyu geri alır.
 */
export function BoardVotes({
  board,
  voterId,
  defaultName,
  locale,
}: {
  readonly board: BoardView;
  /** Bu tarayıcıdan verilmiş oyların sahibi; ilk ziyarette null. */
  readonly voterId: string | null;
  readonly defaultName: string;
  readonly locale: Locale;
}) {
  const t = useTranslations('web.boards');
  const router = useRouter();
  const hydrated = useHydrated();
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(defaultName);
  const [asked, setAsked] = useState<{ id: string; choice: BoardChoice } | null>(null);
  const [state, setState] = useState<FormState>(IDLE);
  const [pending, start] = useTransition();
  const me = board.voters.find((voter) => voter.id === voterId);
  const saved: Votes = Object.fromEntries((me?.votes ?? []).map((v) => [v.listingId, v.choice]));
  const [mine, choose] = useOptimistic(
    saved,
    (votes: Votes, next: { id: string; choice: BoardChoice | null }): Votes => ({
      ...votes,
      [next.id]: next.choice ?? undefined,
    }),
  );

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [router]);

  const send = (id: string, choice: BoardChoice | null, voterName: string | null) =>
    start(async () => {
      choose({ id, choice });
      const result = await voteBoardAction(board.token, id, choice, voterName);
      setState(result);
      if (result.status === 'success') dialog.current?.close();
    });
  const press = (id: string, choice: BoardChoice) => {
    if (me) {
      send(id, mine[id] === choice ? null : choice, null);
      return;
    }
    setAsked({ id, choice });
    setState(IDLE);
    dialog.current?.showModal();
  };

  return (
    <>
      {me ? <FormAlert state={state} /> : null}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="board-items">
        {board.items.map((item) => {
          const votes = votesFor(board.voters, item.id);
          const leads = board.leader === item.id;
          return (
            <li
              key={item.id}
              className={cn(
                'relative flex flex-col overflow-hidden rounded-2xl border bg-card transition-shadow',
                leads
                  ? 'border-trust shadow-lg shadow-trust/20 ring-2 ring-trust'
                  : 'border-border',
              )}
              data-testid="board-item"
              data-leader={leads}
            >
              <Link
                href={{
                  pathname: '/listing/[slug]',
                  params: { slug: listingSlugParam(item.slug, item.id) },
                }}
                target="_blank"
                className="group flex flex-1 flex-col"
              >
                <span className="relative block overflow-hidden bg-muted">
                  {item.cover ? (
                    // eslint-disable-next-line @next/next/no-img-element -- depodaki küçük görsel
                    <img
                      src={item.cover}
                      alt=""
                      width={480}
                      height={360}
                      className="aspect-[4/3] w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <span aria-hidden className="block aspect-[4/3] w-full" />
                  )}
                  {leads ? (
                    <Badge
                      tone="trust"
                      className="absolute left-3 top-3 bg-trust px-3 py-1 text-sm font-bold text-trust-foreground shadow-lg"
                      data-testid="board-leader"
                    >
                      {t('leader')}
                    </Badge>
                  ) : null}
                  {item.status === 'ACTIVE' ? null : (
                    <Badge tone="neutral" className="absolute right-3 top-3">
                      {t('notForSale')}
                    </Badge>
                  )}
                </span>
                <span className="flex flex-1 flex-col gap-1 p-4 pb-3">
                  <span className="line-clamp-2 font-semibold group-hover:underline">
                    {item.title}
                  </span>
                  <span className="mt-auto flex flex-wrap items-baseline justify-between gap-x-3">
                    {item.price ? (
                      <span className="text-xl font-black tabular-nums text-price">
                        {formatPrice(item.price, locale)}
                      </span>
                    ) : null}
                    {item.place.length > 0 ? (
                      <span className="text-xs text-muted-foreground">{item.place.join(', ')}</span>
                    ) : null}
                  </span>
                </span>
              </Link>
              <div
                role="group"
                aria-label={t('voteFor', { title: item.title })}
                className="grid grid-cols-3 gap-2 px-4"
              >
                {BOARD_CHOICES.map((choice) => (
                  <button
                    key={choice}
                    type="button"
                    aria-pressed={mine[item.id] === choice}
                    disabled={!hydrated || pending}
                    onClick={() => press(item.id, choice)}
                    className={cn(
                      'flex flex-col items-center gap-1 rounded-xl border border-border px-1 py-2 text-xs font-semibold transition hover:bg-muted active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      PRESSED[choice],
                    )}
                    data-testid={`board-vote-${choice}`}
                  >
                    <Icon choice={choice} size={20} />
                    {t(`choices.${choice}`)}
                  </button>
                ))}
              </div>
              <ul className="flex min-h-12 flex-wrap items-center gap-1.5 p-4 pt-3">
                {votes.length === 0 ? (
                  <li className="text-xs text-muted-foreground">{t('noVotes')}</li>
                ) : null}
                {votes.map((vote) => (
                  <li
                    key={vote.id}
                    className="flex items-center gap-1.5 rounded-full bg-muted py-0.5 pl-0.5 pr-2.5 text-xs"
                    data-testid="board-vote"
                  >
                    <span
                      className={cn(
                        'flex size-6 items-center justify-center rounded-full',
                        FACE[vote.choice],
                      )}
                    >
                      <Icon choice={vote.choice} size={13} />
                    </span>
                    {vote.name}
                    <span className="sr-only">{t(`choices.${vote.choice}`)}</span>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
      <dialog
        ref={dialog}
        aria-labelledby="board-name-title"
        className="m-auto w-[min(24rem,calc(100vw-1.5rem))] rounded-2xl border border-border bg-card-solid p-6 text-foreground backdrop:bg-black/60"
        data-testid="board-name-dialog"
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (asked && name.trim()) send(asked.id, asked.choice, name.trim());
          }}
        >
          <div className="flex flex-col gap-1">
            <h2 id="board-name-title" className="text-lg font-semibold">
              {t('whoTitle')}
            </h2>
            <p className="text-sm text-muted-foreground">{t('whoHint')}</p>
          </div>
          <label className="flex flex-col gap-1 text-sm font-medium">
            {t('yourName')}
            <Input
              value={name}
              maxLength={30}
              required
              autoComplete="given-name"
              onChange={(event) => setName(event.target.value)}
              data-testid="board-name"
            />
          </label>
          <FormAlert state={state} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => dialog.current?.close()}>
              {t('cancel')}
            </Button>
            <Button
              type="submit"
              disabled={pending}
              aria-busy={pending}
              data-testid="board-name-save"
            >
              {t('sendVote')}
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}

/** Oy verenlerin baş harfleri, üst üste binen yuvarlaklar. */
export function BoardFaces({
  voters,
  locale,
}: {
  readonly voters: BoardView['voters'];
  readonly locale: Locale;
}) {
  return (
    <ul className="flex -space-x-2" data-testid="board-voters">
      {voters.map((voter) => (
        <li
          key={voter.id}
          title={voter.name}
          className="flex size-10 items-center justify-center rounded-full border-2 border-[#2b2d36] bg-white text-sm font-black text-[#2b2d36]"
        >
          <span aria-hidden>{initial(voter.name, locale)}</span>
          <span className="sr-only">{voter.name}</span>
        </li>
      ))}
    </ul>
  );
}
