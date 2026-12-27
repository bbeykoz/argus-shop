import { localizedUrl } from '@argus/config';
import { Alert, Badge, Card } from '@argus/ui';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { ActionButton } from '../../../../../components/action-button';
import { RejectForm } from '../../../../../components/moderation/reject-form';
import { VideoReview } from '../../../../../components/moderation/video-review';
import { NoAccess } from '../../../../../components/shell';
import { serverEnv } from '../../../../../env';
import { Link } from '../../../../../i18n/navigation';
import { isUuid } from '../../../../../lib/catalog';
import { actorKind, flagCodeKey, parseFraudExcerpt } from '../../../../../lib/moderation';
import { marketSegment } from '../../../../../lib/staff';
import {
  approveListingAction,
  rejectListingAction,
  removePhotoAction,
  resolveReportsAction,
} from '../../../../../server/actions/moderation';
import { formatters } from '../../../../../server/format';
import { staffAccess } from '../../../../../server/guard';
import { loadListingReports, loadModerationListing } from '../../../../../server/moderation';

function Section({
  title,
  children,
  testId,
}: {
  readonly title: string;
  readonly children: ReactNode;
  readonly testId?: string;
}) {
  return (
    <Card className="flex flex-col gap-3" data-testid={testId}>
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </Card>
  );
}

/**
 * İlan incelemesi (MODERATOR): içerik, fotoğraflar, işaretler, şikâyetler, geçmiş ve karar.
 * İnceleme kuyruğundan ve şikâyet kuyruğundan aynı sayfaya gelinir.
 */
export default async function ModerationListingPage({
  params,
}: PageProps<'/[locale]/[market]/moderation/[id]'>) {
  const { market: segment, id } = await params;
  const access = await staffAccess(segment, 'MODERATOR');
  if (!access.ok) return <NoAccess />;
  if (!isUuid(id)) notFound();
  const t = await getTranslations();
  const format = await formatters(access.market);

  const [listing, reports] = await Promise.all([
    loadModerationListing(access.market, id),
    loadListingReports(access.market, id),
  ]);
  if (!listing.ok) {
    if (listing.error.status === 404) notFound();
    return <Alert tone="danger">{listing.error.message}</Alert>;
  }
  const item = listing.data;
  const openReports = reports.ok ? reports.data.items.filter((r) => r.status === 'OPEN') : [];
  const reviewable = item.status === 'PENDING_REVIEW';
  const rejectable = reviewable || item.status === 'ACTIVE';
  const publicUrl =
    item.status === 'ACTIVE' || item.status === 'SOLD'
      ? localizedUrl(serverEnv().siteUrls[access.market], format.locale, 'listing', undefined, {
          slug: item.slug ? `${item.slug}-${item.id}` : item.id,
        })
      : null;

  return (
    <div className="flex flex-col gap-6">
      <nav className="text-sm text-muted-foreground">
        <Link href={`/${marketSegment(access.market)}/moderation`} className="hover:underline">
          {t('admin.moderation.detail.back')}
        </Link>
      </nav>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold" data-testid="listing-title">
          {item.title}
        </h1>
        <Badge tone="primary" data-testid="listing-status">
          {t(`listing.status.${item.status}`)}
        </Badge>
        {publicUrl ? (
          <a href={publicUrl} className="text-sm font-medium text-primary hover:underline">
            {t('admin.moderation.detail.publicPage')}
          </a>
        ) : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="flex flex-col gap-6">
          <Section title={t('admin.moderation.detail.photos')}>
            {item.photos.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t('admin.moderation.detail.noPhotos')}
              </p>
            ) : (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="moderation-photos">
                {item.photos.map((photo) => (
                  <li key={photo.id} className="flex flex-col gap-2">
                    {photo.status === 'READY' ? (
                      <a href={photo.large} target="_blank" rel="noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element -- depodan görsel */}
                        <img
                          src={photo.medium}
                          alt=""
                          className="aspect-square w-full rounded-md object-cover"
                        />
                      </a>
                    ) : (
                      <div className="flex aspect-square items-center justify-center rounded-md bg-muted p-2 text-center text-xs">
                        {photo.status === 'FAILED'
                          ? t('admin.moderation.detail.photoFailed')
                          : t('admin.moderation.detail.photoProcessing')}
                      </div>
                    )}
                    <ActionButton
                      action={removePhotoAction.bind(null, segment, item.id, photo.id)}
                      label={t('admin.moderation.detail.removePhoto')}
                      variant="outline"
                      size="sm"
                    />
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {item.video ? (
            <Section title={t('admin.videos.section')} testId="moderation-video">
              <VideoReview segment={segment} video={item.video} />
            </Section>
          ) : null}

          <Section title={t('admin.moderation.detail.description')}>
            <p className="text-sm whitespace-pre-line" data-testid="listing-description">
              {item.description}
            </p>
            {item.attributes.length > 0 ? (
              <dl className="grid grid-cols-2 gap-2 text-sm">
                {item.attributes.map((attribute) => (
                  <div key={attribute.key} className="contents">
                    <dt className="text-muted-foreground">{attribute.name}</dt>
                    <dd>
                      {attribute.label ?? String(attribute.value)}
                      {attribute.unit ? ` ${attribute.unit}` : ''}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </Section>

          <Section title={t('admin.moderation.detail.flags')} testId="listing-flags">
            {item.flags.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t('admin.moderation.detail.noFlags')}
              </p>
            ) : (
              <ul className="flex flex-col gap-2 text-sm">
                {item.flags.map((flag) => (
                  <li key={flag.id} className="flex flex-col gap-1 border-t border-border pt-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={flag.resolution ? 'neutral' : 'accent'}>
                        {flag.resolution
                          ? t(`admin.moderation.detail.resolutions.${flag.resolution}`)
                          : t('admin.moderation.detail.open')}
                      </Badge>
                      <span className="font-medium">
                        {t(`moderation.flagSources.${flag.source}`)}
                        {' · '}
                        {t(flagCodeKey(flag.code) as 'moderation.reasons.OTHER')}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {format.dateTime(flag.createdAt)}
                      </span>
                    </div>
                    {flag.field ? (
                      <span className="text-xs text-muted-foreground">
                        {t('admin.moderation.detail.field', { field: flag.field })}
                      </span>
                    ) : null}
                    {flag.excerpt && flag.source === 'FRAUD' && parseFraudExcerpt(flag.excerpt) ? (
                      <span className="text-xs text-muted-foreground" data-testid="fraud-signals">
                        {[
                          t('admin.risk.score', {
                            score: parseFraudExcerpt(flag.excerpt)?.score ?? 0,
                          }),
                          ...(parseFraudExcerpt(flag.excerpt)?.codes ?? []).map((code) =>
                            t(`risk.signals.${code}` as 'risk.signals.SAME_PARTY'),
                          ),
                        ].join(' · ')}
                      </span>
                    ) : flag.excerpt ? (
                      <code className="rounded bg-muted px-1">{flag.excerpt}</code>
                    ) : null}
                    {flag.relatedListingId ? (
                      <Link
                        href={`/${marketSegment(access.market)}/moderation/${flag.relatedListingId}`}
                        className="text-primary hover:underline"
                      >
                        {t('admin.moderation.detail.related')}
                      </Link>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title={t('admin.reports.section')} testId="listing-reports">
            {!reports.ok ? (
              <Alert tone="danger">{reports.error.message}</Alert>
            ) : reports.data.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('admin.reports.none')}</p>
            ) : (
              <ul className="flex flex-col gap-2 text-sm">
                {reports.data.items.map((report) => (
                  <li key={report.id} className="flex flex-col gap-1 border-t border-border pt-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={report.status === 'OPEN' ? 'accent' : 'neutral'}>
                        {t(`admin.reports.statuses.${report.status}`)}
                      </Badge>
                      <span className="font-medium">
                        {t(`listing.reports.reasons.${report.reason}`)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {format.dateTime(report.createdAt)}
                      </span>
                    </div>
                    {report.note ? <p className="whitespace-pre-line">{report.note}</p> : null}
                  </li>
                ))}
              </ul>
            )}
            {openReports.length > 0 ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <ActionButton
                  action={resolveReportsAction.bind(null, segment, item.id, 'DISMISSED')}
                  label={t('admin.reports.dismiss')}
                  hint={t('admin.reports.dismissHint')}
                  variant="outline"
                  testId="reports-dismiss"
                />
                <ActionButton
                  action={resolveReportsAction.bind(null, segment, item.id, 'ACTIONED')}
                  label={t('admin.reports.action')}
                  hint={t('admin.reports.actionHint')}
                  variant="outline"
                  testId="reports-action"
                />
              </div>
            ) : null}
          </Section>
        </div>

        <div className="flex flex-col gap-6">
          <Card className="flex flex-col gap-2 text-sm">
            <dl className="grid gap-2">
              <dt className="text-muted-foreground">{t('admin.moderation.detail.price')}</dt>
              <dd className="font-semibold" data-testid="listing-price">
                {format.money(item.price) ?? t('admin.moderation.detail.noPrice')}
              </dd>
              <dt className="text-muted-foreground">{t('admin.moderation.detail.category')}</dt>
              <dd>{item.category.path.map((c) => c.name).join(' › ')}</dd>
              {item.location ? (
                <>
                  <dt className="text-muted-foreground">{t('admin.moderation.detail.location')}</dt>
                  <dd>
                    {[...item.location.path.map((p) => p.name), item.location.neighborhood]
                      .filter(Boolean)
                      .join(', ')}
                  </dd>
                </>
              ) : null}
              <dt className="text-muted-foreground">{t('admin.moderation.detail.seller')}</dt>
              <dd>
                {item.seller.displayName}
                <span className="block text-xs text-muted-foreground">
                  {t('admin.moderation.detail.trust', { score: item.seller.trustScore })}
                </span>
                <Link
                  href={`/${marketSegment(access.market)}/users/${item.sellerId}/penalties?listing=${item.id}`}
                  className="block text-xs text-primary hover:underline"
                >
                  {t('admin.penalties.open')}
                </Link>
              </dd>
            </dl>
          </Card>

          <Section title={t('admin.moderation.decision.title')} testId="decision">
            {reviewable ? (
              <ActionButton
                action={approveListingAction.bind(null, segment, item.id)}
                label={t('admin.moderation.decision.approve')}
                variant="trust"
                testId="approve"
              />
            ) : null}
            {rejectable ? (
              <RejectForm action={rejectListingAction.bind(null, segment, item.id)} />
            ) : (
              <p className="text-sm text-muted-foreground">{t('admin.moderation.decision.none')}</p>
            )}
          </Section>

          <Section title={t('admin.moderation.detail.history')}>
            {item.events.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t('admin.moderation.detail.noHistory')}
              </p>
            ) : (
              <ol className="flex flex-col gap-2 text-sm">
                {item.events.map((event) => (
                  <li key={`${event.createdAt}-${event.toStatus}`} className="flex flex-col">
                    <span className="font-medium">
                      {event.fromStatus ? `${t(`listing.status.${event.fromStatus}`)} → ` : ''}
                      {t(`listing.status.${event.toStatus}`)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {t(
                        `admin.moderation.detail.actors.${actorKind(event.actorId, item.sellerId)}`,
                      )}
                      {' · '}
                      {format.dateTime(event.createdAt)}
                    </span>
                    {event.reason ? <span className="text-xs">{event.reason}</span> : null}
                  </li>
                ))}
              </ol>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}
