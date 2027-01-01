import { buttonVariants } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { BoardFaces, BoardVotes } from '../../../../components/boards/board-votes';
import { ShareButton } from '../../../../components/listing/share-button';
import { serverEnv } from '../../../../env';
import { getPathname, Link } from '../../../../i18n/navigation';
import { agreed } from '../../../../lib/boards';
import { boardIdentity, loadBoard } from '../../../../server/boards';
import { pageContext } from '../../../../server/context';
import { currentUser } from '../../../../server/session';

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/choose-together/[token]'>): Promise<Metadata> {
  const t = await getTranslations('web.boards');
  const board = await loadBoard((await params).token);
  const title = board?.title ?? t('title');
  const cover = board?.items.find((item) => item.cover)?.cover;
  return {
    title,
    // Bağlantıyı bilen açar; arama motoruna ve başka siteye adres sızmaz.
    robots: { index: false, follow: false },
    referrer: 'same-origin',
    ...(board
      ? {
          openGraph: {
            title,
            description: t('intro', { name: board.owner.name, count: board.items.length }),
            ...(cover ? { images: [cover] } : {}),
          },
        }
      : {}),
  };
}

/** Birlikte seçelim (ADR-0143): bağlantıyı açan herkes oy verir, öne çıkan ilan hemen görünür. */
export default async function BoardPage({
  params,
}: PageProps<'/[locale]/choose-together/[token]'>) {
  const { token } = await params;
  const [board, me, identity, t, { market, locale, date }] = await Promise.all([
    loadBoard(token),
    currentUser(),
    boardIdentity(token),
    getTranslations('web.boards'),
    pageContext(),
  ]);
  if (!board) {
    return (
      <div
        className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-16 text-center"
        data-testid="board-gone"
      >
        <h1 className="text-2xl font-bold">{t('goneTitle')}</h1>
        <p className="text-muted-foreground">{t('goneBody')}</p>
        <Link href="/" className={buttonVariants({ size: 'lg' })}>
          {t('home')}
        </Link>
      </div>
    );
  }
  const url = `${serverEnv().siteUrls[market]}${getPathname({
    href: { pathname: '/choose-together/[token]', params: { token } },
    locale,
  })}`;
  const title = board.title ?? t('title');
  const leader = board.items.find((item) => item.id === board.leader);
  const message = t('shareText', { title });
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6 sm:py-10">
      <section
        aria-labelledby="board-title"
        className="auth-panel flex flex-col gap-6 rounded-3xl p-6 text-white sm:p-9"
        data-testid="board-page"
      >
        <div className="flex flex-col gap-2">
          <h1
            id="board-title"
            className="text-balance text-3xl font-black leading-tight tracking-tight sm:text-4xl"
          >
            {title}
          </h1>
          <p className="max-w-2xl text-white/85">
            {t('intro', { name: board.owner.name, count: board.items.length })}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {board.voters.length > 0 ? <BoardFaces voters={board.voters} locale={locale} /> : null}
            <p className="text-sm text-white/85" data-testid="board-count">
              {t('voted', { count: board.voters.length })}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-card-solid p-2 text-foreground">
            <a
              href={`https://wa.me/?text=${encodeURIComponent(`${message} ${url}`)}`}
              target="_blank"
              rel="noreferrer noopener"
              className={buttonVariants({ variant: 'trust', size: 'sm' })}
              data-testid="board-whatsapp"
            >
              {t('whatsapp')}
            </a>
            <ShareButton url={url} title={message} />
          </div>
        </div>
      </section>
      {leader && agreed(board) ? (
        <p
          className="rounded-2xl bg-trust p-4 text-center text-lg font-black text-trust-foreground"
          data-testid="board-agreed"
        >
          {t('agreed', { title: leader.title })}
        </p>
      ) : null}
      <BoardVotes
        board={board}
        voterId={identity?.id ?? null}
        defaultName={me?.displayName ?? ''}
        locale={locale}
      />
      <p className="text-center text-xs text-muted-foreground">
        {t('expires', { date: date(board.expiresAt) })}
      </p>
    </div>
  );
}
