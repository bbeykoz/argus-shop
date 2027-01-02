import { formatMoney } from '@argus/i18n';
import { Badge, buttonVariants } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { CloseRequest } from '../../../../components/buy-requests/close-request';
import { RenewRequest } from '../../../../components/buy-requests/renew-request';
import { Section } from '../../../../components/page-shell';
import { CategoryIcon } from '../../../../components/world/category-icon';
import { Link } from '../../../../i18n/navigation';
import { requestLook } from '../../../../lib/buy-requests';
import { loadMyBuyRequests } from '../../../../server/buy-requests';
import { pageContext } from '../../../../server/context';
import { requireUser } from '../../../../server/require-user';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.buyRequests.mine');
  return { title: t('title'), robots: { index: false } };
}

/** Alım ilanlarım (ADR-0134): durum, gelen öneri sayısı ve kapatma. */
export default async function MyWantedPage() {
  await requireUser('/account/wanted');
  const [t, tMine, { locale, date }, requests] = await Promise.all([
    getTranslations('web.buyRequests'),
    getTranslations('web.buyRequests.mine'),
    pageContext(),
    loadMyBuyRequests(),
  ]);
  const create = (
    <Link href="/wanted/new" className={buttonVariants({ size: 'sm', className: 'self-start' })}>
      {t('create')}
    </Link>
  );
  return (
    <Section title={tMine('title')} description={tMine('description')}>
      {requests.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-6 text-center text-sm">
          <p className="text-muted-foreground" data-testid="no-wanted">
            {tMine('empty')}
          </p>
          {create}
        </div>
      ) : (
        <>
          {create}
          <ul className="flex flex-col divide-y divide-border" data-testid="my-wanted">
            {requests.map((request) => (
              <li key={request.id} className="flex flex-wrap items-start gap-4 py-4">
                <CategoryIcon {...requestLook(request)} />
                <div className="flex min-w-48 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Gizlenen alım ilanının sayfası herkese kapalıdır. */}
                    {request.state === 'HIDDEN' ? (
                      <span className="font-semibold">{request.title}</span>
                    ) : (
                      <Link
                        href={{ pathname: '/wanted/[id]', params: { id: request.id } }}
                        className="font-semibold hover:underline"
                      >
                        {request.title}
                      </Link>
                    )}
                    <Badge tone={request.state === 'ACTIVE' ? 'trust' : 'neutral'}>
                      {t(`state.${request.state}`)}
                    </Badge>
                  </div>
                  <p className="text-sm">
                    {request.budget
                      ? formatMoney(request.budget, locale, { trimZeros: true })
                      : t('openBudget')}
                    {' · '}
                    <strong>{t('offers', { count: request.offerCount })}</strong>
                  </p>
                  <p className="text-xs text-muted-foreground">{date(request.createdAt)}</p>
                  {request.note ? (
                    <p className="text-sm text-danger">{tMine('reason', { note: request.note })}</p>
                  ) : null}
                </div>
                {request.state === 'ACTIVE' ? <CloseRequest id={request.id} /> : null}
                {request.state === 'EXPIRED' ? <RenewRequest id={request.id} /> : null}
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
  );
}
