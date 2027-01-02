import { FAQ_TOPICS } from '@argus/config';
import type { Locale } from '@argus/types';
import { Alert, Badge, Button, buttonVariants, Card } from '@argus/ui';
import { getLocale, getTranslations } from 'next-intl/server';
import { NoAccess } from '../../../../components/shell';
import { Link } from '../../../../i18n/navigation';
import { faqQuestion, movedRefs } from '../../../../lib/faq';
import { marketSegment } from '../../../../lib/staff';
import { orderFaqAction } from '../../../../server/actions/faq';
import { loadFaq } from '../../../../server/faq';
import { staffAccess } from '../../../../server/guard';

const ARROWS = { up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6' } as const;
const MOVES = [
  { direction: 'up', by: -1 },
  { direction: 'down', by: 1 },
] as const;

/** Sık sorulan sorular (ADMIN, ADR-0153): başlıklara göre liste, sıralama ve düzenleme. */
export default async function FaqPage({ params }: PageProps<'/[locale]/[market]/faq'>) {
  const { market: segment } = await params;
  const access = await staffAccess(segment, 'ADMIN');
  if (!access.ok) return <NoAccess />;
  const t = await getTranslations('admin.faq');
  const tTopic = await getTranslations('info.faq.groups');
  const tLanguage = await getTranslations('common.language');
  const locale = (await getLocale()) as Locale;
  const result = await loadFaq(access.market);
  if (!result.ok) return <Alert tone="danger">{result.error.message}</Alert>;
  const view = result.data;
  const base = `/${marketSegment(access.market)}/faq`;

  return (
    <div className="flex flex-col gap-6" data-testid="faq-page">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-bold">{t('title')}</h1>
          <p className="text-muted-foreground">{t('body')}</p>
        </div>
        <Link href={`${base}/new`} className={buttonVariants()} data-testid="faq-add">
          {t('add')}
        </Link>
      </div>
      {FAQ_TOPICS.map((topic) => {
        const items = view.items.filter((item) => item.topic === topic);
        const refs = items.map((item) => item.ref);
        return (
          <Card key={topic} className="flex flex-col gap-2" data-testid={`faq-topic-${topic}`}>
            <h2 className="text-lg font-semibold">{tTopic(topic)}</h2>
            {items.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('empty')}</p>
            ) : (
              <ol className="flex flex-col divide-y divide-border">
                {items.map((item, index) => {
                  const question = faqQuestion(item, locale, view.defaultLocale);
                  const edited = view.locales.filter((language) => item.texts[language]);
                  return (
                    <li
                      key={item.ref}
                      className="flex flex-wrap items-center gap-3 py-2"
                      data-testid={`faq-row-${item.ref}`}
                    >
                      <div className="flex gap-1">
                        {MOVES.map(({ direction, by }) => {
                          const next = movedRefs(refs, index, by);
                          return (
                            <form
                              key={direction}
                              action={orderFaqAction.bind(null, segment, topic, next ?? refs)}
                            >
                              <Button
                                type="submit"
                                variant="outline"
                                size="sm"
                                className="px-2"
                                disabled={next === null}
                                aria-label={t(direction, { question })}
                                data-testid={`faq-${direction}`}
                              >
                                <svg
                                  viewBox="0 0 24 24"
                                  aria-hidden
                                  className="size-4 fill-none stroke-current stroke-2"
                                >
                                  <path d={ARROWS[direction]} />
                                </svg>
                              </Button>
                            </form>
                          );
                        })}
                      </div>
                      <div className="order-first flex min-w-0 basis-full flex-col gap-1 sm:order-none sm:flex-1 sm:basis-60">
                        <span className={item.hidden ? 'text-muted-foreground' : 'font-medium'}>
                          {question}
                        </span>
                        <span className="flex flex-wrap gap-1 empty:hidden">
                          {item.hidden ? <Badge tone="warning">{t('badge.hidden')}</Badge> : null}
                          {item.offered ? null : <Badge>{t('badge.notOffered')}</Badge>}
                          {item.builtIn ? null : <Badge tone="accent">{t('badge.added')}</Badge>}
                          {item.builtIn && edited.length > 0 ? (
                            <Badge tone="trust">
                              {t('badge.edited', {
                                languages: edited.map((language) => tLanguage(language)).join(', '),
                              })}
                            </Badge>
                          ) : null}
                        </span>
                      </div>
                      <Link
                        href={`${base}/${item.ref}`}
                        className={buttonVariants({
                          variant: 'outline',
                          size: 'sm',
                          className: 'ml-auto',
                        })}
                      >
                        {t('edit')}
                      </Link>
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>
        );
      })}
    </div>
  );
}
