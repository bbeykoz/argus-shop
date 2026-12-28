import { buttonVariants, Card } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { InboxList, MessagesFrame } from '../../../components/messaging/inbox-list';
import { CategoryIcon } from '../../../components/world/category-icon';
import { Link } from '../../../i18n/navigation';
import { loadInbox } from '../../../server/messaging';
import { requireUser } from '../../../server/require-user';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.messages');
  return { title: t('title'), robots: { index: false } };
}

/** Gelen kutusu (Faz 4d): bütün marketlerdeki sohbetler, son iletiye göre. */
export default async function MessagesPage({ searchParams }: PageProps<'/[locale]/messages'>) {
  await requireUser('/messages');
  const t = await getTranslations('web.messages');
  const tSafety = await getTranslations('safety.page');
  const cursor = (await searchParams)['cursor'];
  const inbox = await loadInbox(typeof cursor === 'string' ? cursor : undefined);

  if (inbox.items.length === 0) {
    return (
      <div className="mx-auto flex max-w-4xl flex-col gap-4 px-4 py-8">
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <Card
          className="flex flex-col items-center gap-4 px-6 py-14 text-center"
          data-testid="inbox-empty"
        >
          <CategoryIcon icon="mail" tint="#2563eb" className="size-20 rounded-3xl" />
          <div className="flex flex-col gap-1">
            <p className="text-xl font-bold">{t('empty')}</p>
            <p className="max-w-sm text-sm text-muted-foreground">{t('emptyHint')}</p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Link href="/search" className={buttonVariants({})}>
              {t('browse')}
            </Link>
            <Link href="/safe-shopping" className={buttonVariants({ variant: 'outline' })}>
              {tSafety('title')}
            </Link>
          </div>
        </Card>
      </div>
    );
  }
  return (
    <MessagesFrame
      title={t('title')}
      open={false}
      list={<InboxList items={inbox.items} nextCursor={inbox.nextCursor} />}
    >
      <Card
        className="flex h-full flex-col items-center justify-center gap-4 text-center"
        data-testid="inbox-pick"
      >
        <CategoryIcon icon="mail" tint="#2563eb" className="size-20 rounded-3xl" />
        <div className="flex flex-col gap-1">
          <p className="text-xl font-bold">{t('pick')}</p>
          <p className="max-w-sm text-sm text-muted-foreground">{t('pickHint')}</p>
        </div>
      </Card>
    </MessagesFrame>
  );
}
