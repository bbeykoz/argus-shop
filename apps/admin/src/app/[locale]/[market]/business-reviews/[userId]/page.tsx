import { Alert, Badge, Card } from '@argus/ui';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ActionButton } from '../../../../../components/action-button';
import { NoAccess } from '../../../../../components/shell';
import { BusinessRejectForm } from '../../../../../components/users/business-forms';
import { Link } from '../../../../../i18n/navigation';
import { marketSegment, USER_VIEW_ROLES, hasRole } from '../../../../../lib/staff';
import { isUserId } from '../../../../../lib/users';
import { approveBusinessAction } from '../../../../../server/actions/users';
import { formatters } from '../../../../../server/format';
import { staffAccess } from '../../../../../server/guard';
import { loadBusiness } from '../../../../../server/users';

/**
 * Kurumsal başvuru ayrıntısı (RISK, ADR-0052): bilgiler belgelerle karşılaştırılır (vergi
 * numarası açık, doğrulanmış kimlik adı yanında). Belgeler kısa ömürlü bağlantıyla açılır;
 * görüntüleme denetim kaydına yazılır.
 */
export default async function BusinessReviewPage({
  params,
}: PageProps<'/[locale]/[market]/business-reviews/[userId]'>) {
  const { market: segment, userId } = await params;
  const access = await staffAccess(segment, 'RISK');
  if (!access.ok) return <NoAccess />;
  if (!isUserId(userId)) notFound();
  const t = await getTranslations();
  const format = await formatters(access.market);
  const result = await loadBusiness(access.market, userId);
  if (!result.ok) {
    if (result.error.status === 404) notFound();
    return <Alert tone="danger">{result.error.message}</Alert>;
  }
  const b = result.data;
  const base = `/${marketSegment(access.market)}`;
  const canSeeUser = hasRole(access.staff, USER_VIEW_ROLES);
  const yes = (on: boolean) => t(on ? 'admin.users.yes' : 'admin.users.no');
  const none = t('admin.users.none');
  const fields = [
    ['taxIdType', b.taxIdType],
    ['taxId', b.taxId],
    ['legalName', b.legalName],
    ['taxOffice', b.taxOffice ?? none],
    ['vatNumber', b.vatNumber ?? none],
    ['address', [b.addressLine, b.district, b.city, b.postalCode].filter(Boolean).join(', ')],
    ['invoiceEmail', b.invoiceEmail ?? none],
  ] as const;

  return (
    <div className="flex flex-col gap-6" data-testid="business-review">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">{b.legalName}</h1>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge tone={b.status === 'APPROVED' ? 'trust' : 'neutral'} data-testid="business-status">
            {t(`admin.businessReviews.status.${b.status}`)}
          </Badge>
          {b.submittedAt ? (
            <span className="text-muted-foreground">
              {t('admin.businessReviews.submittedAt', { at: format.dateTime(b.submittedAt) })}
            </span>
          ) : null}
        </div>
        <p className="text-sm text-muted-foreground">{t('admin.businessReviews.auditNotice')}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t('admin.businessReviews.company')}</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            {fields.map(([key, value]) => (
              <div key={key} className="contents">
                <dt className="text-muted-foreground">
                  {t(`admin.businessReviews.fields.${key}`)}
                </dt>
                <dd className="break-words" data-testid={`business-${key}`}>
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </Card>

        <Card className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t('admin.businessReviews.owner')}</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">{t('admin.businessReviews.verifiedName')}</dt>
            <dd data-testid="business-verified-name">{b.owner.verifiedName ?? none}</dd>
            <dt className="text-muted-foreground">{t('admin.users.fields.identity')}</dt>
            <dd>{yes(b.owner.identityVerified)}</dd>
            <dt className="text-muted-foreground">{t('admin.users.fields.kycLevel')}</dt>
            <dd>{b.owner.kycLevel}</dd>
            <dt className="text-muted-foreground">{t('admin.users.statusLabel')}</dt>
            <dd>{t(`admin.users.status.${b.owner.status}`)}</dd>
            <dt className="text-muted-foreground">{t('admin.users.fields.createdAt')}</dt>
            <dd>{format.dateTime(b.owner.createdAt)}</dd>
          </dl>
          {canSeeUser ? (
            <Link
              href={`${base}/users/${b.userId}`}
              className="text-sm font-medium text-primary hover:underline"
            >
              {t('admin.businessReviews.openUser')}
            </Link>
          ) : null}
        </Card>

        <Card className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t('admin.businessReviews.documentsTitle')}</h2>
          <p className="text-xs text-muted-foreground">
            {t('admin.businessReviews.documentsHint')}
          </p>
          <ul className="flex flex-col gap-2 text-sm" data-testid="business-documents">
            {b.documents.map((doc) => (
              <li key={doc.index}>
                <a
                  href={doc.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-primary hover:underline"
                >
                  {t('admin.businessReviews.document', {
                    number: doc.index + 1,
                    type: doc.type.toUpperCase(),
                  })}
                </a>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">{t('admin.businessReviews.decision')}</h2>
          {b.status === 'PENDING' ? (
            <>
              <ActionButton
                action={approveBusinessAction.bind(null, segment, b.userId)}
                label={t('admin.businessReviews.approve')}
                hint={t('admin.businessReviews.approveHint')}
                testId="business-approve"
              />
              <BusinessRejectForm market={segment} userId={b.userId} />
            </>
          ) : (
            <div className="flex flex-col gap-2 text-sm" data-testid="business-decided">
              {b.reviewedAt ? (
                <p>
                  {t('admin.businessReviews.reviewedAt', { at: format.dateTime(b.reviewedAt) })}
                </p>
              ) : null}
              {b.reviewNote ? (
                <p className="whitespace-pre-wrap break-words">
                  {t('admin.businessReviews.note', { note: b.reviewNote })}
                </p>
              ) : null}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
