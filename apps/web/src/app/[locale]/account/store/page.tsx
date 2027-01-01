import { formatMoney } from '@argus/i18n';
import type { Money } from '@argus/types';
import { Alert, Badge, Button, buttonVariants } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { randomUUID } from 'node:crypto';
import { Section } from '../../../../components/page-shell';
import {
  InviteForm,
  JoinStoreForm,
  StoreForm,
  StoreImageForm,
  StorePlansForm,
} from '../../../../components/store/store-forms';
import { Link } from '../../../../i18n/navigation';
import {
  activityKey,
  activityTarget,
  isActivityAction,
  type StorePurchaseStatus,
  STORE_IMAGES,
} from '../../../../lib/stores';
import {
  actAsStoreAction,
  leaveStoreAction,
  removeMemberAction,
  removeStoreImageAction,
  revokeInviteAction,
  setAutoRenewAction,
} from '../../../../server/actions/stores';
import { pageContext } from '../../../../server/context';
import { requireUser } from '../../../../server/require-user';
import {
  loadMemberships,
  loadMyStore,
  loadStoreActivity,
  loadStoreTeam,
} from '../../../../server/stores';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.store');
  return { title: t('title'), robots: { index: false } };
}

const RESULTS: Readonly<Record<string, StorePurchaseStatus>> = {
  paid: 'PAID',
  pending: 'PENDING',
  failed: 'FAILED',
};
const RESULT_TONES = { PAID: 'success', PENDING: 'info', FAILED: 'warning' } as const;
const TONES = { PENDING: 'accent', PAID: 'trust', FAILED: 'neutral' } as const;
const CATEGORIES = ['vehicles', 'realEstate', 'digital'] as const;

/** Sunucu eylemiyle tek düğmeli form. */
function ActionButton(props: {
  readonly action: () => Promise<void>;
  readonly label: string;
  readonly danger?: boolean;
  readonly testId?: string;
}) {
  return (
    <form action={props.action}>
      <Button
        type="submit"
        size="sm"
        variant="outline"
        className={props.danger ? 'text-danger' : undefined}
        data-testid={props.testId}
      >
        {props.label}
      </Button>
    </form>
  );
}

/**
 * Mağazam (Faz 8f, ADR-0057, ADR-0058): vitrin, abonelik ve kota, aylık doping kredisi, çalışan
 * ekibi ve etkinlik kaydı, alımlar. Kurumsal başvurusu onaylı olmayan kullanıcı yalnızca
 * çalıştığı mağazaları görür ve davet koduyla katılır.
 */
export default async function MyStorePage({ searchParams }: PageProps<'/[locale]/account/store'>) {
  await requireUser('/account/store');
  const query = await searchParams;
  const page = Math.max(0, Math.min(999, Number(query.activity) || 0));
  const t = await getTranslations('web.store');
  const tPlans = await getTranslations('listing.stores.plans');
  const tMultiBuy = await getTranslations('web.multiBuy.manage');
  const { locale, date, dateTime } = await pageContext();
  const money = (value: Money) => formatMoney(value, locale);
  const [mine, memberships] = await Promise.all([loadMyStore(), loadMemberships()]);
  const approved = mine?.businessStatus === 'APPROVED';
  const [team, activity] =
    approved && mine.store
      ? await Promise.all([loadStoreTeam(), loadStoreActivity(page)])
      : [null, null];
  const result = typeof query.subscribed === 'string' ? RESULTS[query.subscribed] : undefined;
  const active = mine?.subscriptions.filter((s) => s.active) ?? [];
  const categoryName = Object.fromEntries(CATEGORIES.map((key) => [key, t(`categories.${key}`)]));
  const categoryLabel = (key: string) => categoryName[key] ?? key;

  const membershipsSection = (
    <Section title={t('memberships.title')} description={t('memberships.description')}>
      {memberships.length > 0 ? (
        <ul className="flex flex-col divide-y divide-border" data-testid="store-memberships">
          {memberships.map((m) => (
            <li
              key={m.owner}
              className="flex flex-wrap items-center justify-between gap-2 py-2"
              data-testid="store-membership"
            >
              <span className="flex flex-col">
                <span className="font-medium">{m.store?.name ?? t('memberships.unnamed')}</span>
                <span className="text-xs text-muted-foreground">
                  {t('memberships.since', { date: date(m.joinedAt) })}
                  {m.active ? null : ` · ${t('memberships.inactive')}`}
                </span>
              </span>
              <span className="flex gap-2">
                {m.active ? (
                  <ActionButton
                    action={actAsStoreAction.bind(null, m.owner)}
                    label={t('memberships.actAs')}
                    testId="store-act-as"
                  />
                ) : null}
                <ActionButton
                  action={leaveStoreAction.bind(null, m.owner)}
                  label={t('memberships.leave')}
                  danger
                />
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <JoinStoreForm />
    </Section>
  );

  if (!mine) {
    return (
      <div className="flex flex-col gap-6">
        <Section title={t('title')}>
          <Alert tone="danger">{t('unavailable')}</Alert>
        </Section>
        {membershipsSection}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Section title={t('title')} description={t('description')}>
        {result ? (
          <Alert tone={RESULT_TONES[result]} data-testid="store-result">
            {t(`result.${result}`)}
          </Alert>
        ) : null}
        {!approved ? (
          <Alert tone="info" data-testid="store-business-required">
            {t('businessRequired')}{' '}
            <Link href="/account/verification" className="font-medium underline">
              {t('businessLink')}
            </Link>
          </Alert>
        ) : (
          <>
            {mine.store && active.length > 0 ? (
              <Link
                href={{ pathname: '/store/[slug]', params: { slug: mine.store.slug } }}
                className="text-sm font-medium text-primary hover:underline"
                data-testid="store-public-link"
              >
                {t('viewPublic')}
              </Link>
            ) : mine.store ? (
              <p className="text-sm text-muted-foreground">{t('hiddenUntilPlan')}</p>
            ) : null}
            {mine.store ? (
              <Link
                href="/account/store/coupons"
                className={buttonVariants({ variant: 'outline', className: 'self-start' })}
                data-testid="store-coupons-link"
              >
                {t('coupons')}
              </Link>
            ) : null}
            {mine.store ? (
              <Link
                href="/account/store/multi-buy"
                className={buttonVariants({ variant: 'outline', className: 'self-start' })}
                data-testid="store-multi-buy-link"
              >
                {tMultiBuy('link')}
              </Link>
            ) : null}
            <StoreForm store={mine.store} />
          </>
        )}
      </Section>

      {approved && mine.store ? (
        <Section title={t('form.images')}>
          <div className="grid gap-4 sm:grid-cols-2">
            {STORE_IMAGES.map((image) => {
              const url = image === 'logo' ? mine.store!.logoUrl : mine.store!.coverUrl;
              return (
                <div key={image} className="flex min-w-0 flex-col gap-2">
                  {url ? (
                    // İmzalı, süreli depo adresi.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={url}
                      alt=""
                      decoding="async"
                      className={
                        image === 'logo'
                          ? 'h-20 w-20 rounded-lg object-cover'
                          : 'h-24 w-full rounded-lg object-cover'
                      }
                      data-testid={`store-${image}-preview`}
                    />
                  ) : null}
                  <StoreImageForm image={image} />
                  {url ? (
                    <ActionButton
                      action={removeStoreImageAction.bind(null, image)}
                      label={t('form.removeImage')}
                      danger
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
        </Section>
      ) : null}

      {approved ? (
        <Section title={t('subscriptions.title')}>
          {mine.subscriptions.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('subscriptions.empty')}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border" data-testid="store-subscriptions">
              {mine.subscriptions.map((s) => (
                <li
                  key={s.plan}
                  className="flex flex-col gap-2 py-3"
                  data-testid="store-subscription"
                  data-active={s.active ? 'true' : 'false'}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{tPlans(`${s.plan}.name`)}</span>
                    <Badge tone={s.active ? 'trust' : 'neutral'}>
                      {s.active
                        ? t('subscriptions.until', { date: date(s.endsAt) })
                        : t('subscriptions.ended', { date: date(s.endsAt) })}
                    </Badge>
                  </div>
                  {s.renewalFailed ? (
                    <Alert tone="warning">{t('subscriptions.renewalFailed')}</Alert>
                  ) : null}
                  {s.active ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="text-muted-foreground">
                        {s.autoRenew && s.renewalPrice
                          ? t('subscriptions.autoRenewOn', {
                              months: s.renewMonths,
                              amount: money(s.renewalPrice),
                            })
                          : t('subscriptions.autoRenewOff')}
                      </span>
                      <ActionButton
                        action={setAutoRenewAction.bind(null, s.plan, !s.autoRenew)}
                        label={
                          s.autoRenew
                            ? t('subscriptions.disableAutoRenew')
                            : t('subscriptions.enableAutoRenew')
                        }
                        testId={`store-autorenew-${s.plan}`}
                      />
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1" data-testid="store-quotas">
              <h3 className="text-sm font-semibold">{t('quotas.title')}</h3>
              {mine.quotas.map((q) => (
                <p key={q.category} className="text-sm" data-testid={`store-quota-${q.category}`}>
                  {q.limit === null
                    ? t('quotas.unlimited', { category: categoryLabel(q.category) })
                    : t('quotas.usage', {
                        category: categoryLabel(q.category),
                        used: q.used,
                        limit: q.limit,
                      })}
                </p>
              ))}
            </div>
            {mine.credits.length > 0 ? (
              <div className="flex flex-col gap-1" data-testid="store-credits">
                <h3 className="text-sm font-semibold">{t('credits.title')}</h3>
                {mine.credits.map((c) => (
                  <p key={c.plan} className="text-sm">
                    {t('credits.line', {
                      plan: tPlans(`${c.plan}.name`),
                      available: money(c.available),
                      amount: money(c.amount),
                      date: date(c.renewsAt),
                    })}
                  </p>
                ))}
              </div>
            ) : null}
          </div>
        </Section>
      ) : null}

      {approved && mine.store ? (
        <Section title={t('plans.title')} description={t('plans.description')}>
          <StorePlansForm
            key={mine.purchases[0]?.id ?? 'new'}
            plans={mine.plans}
            wallet={mine.wallet}
            locale={locale}
            idempotencyKey={randomUUID()}
            categoryName={categoryName}
          />
        </Section>
      ) : null}

      {team ? (
        <Section title={t('team.title')} description={t('team.description')} id="team">
          <p className="text-sm" data-testid="store-seats">
            {t('team.seats', { used: team.seats.used, limit: team.seats.limit })}
          </p>
          {team.members.length > 0 ? (
            <ul className="flex flex-col divide-y divide-border" data-testid="store-members">
              {team.members.map((m) => (
                <li
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                  data-testid="store-member"
                >
                  <span className="flex flex-col">
                    <span className="font-medium">{m.name ?? t('team.unnamed')}</span>
                    <span className="text-xs text-muted-foreground">
                      {t('team.joined', { date: date(m.joinedAt) })}
                      {m.active ? null : ` · ${t('team.noSeat')}`}
                    </span>
                  </span>
                  <ActionButton
                    action={removeMemberAction.bind(null, m.id)}
                    label={t('team.remove')}
                    danger
                    testId="store-member-remove"
                  />
                </li>
              ))}
            </ul>
          ) : null}
          {team.invites.length > 0 ? (
            <ul className="flex flex-col gap-1" data-testid="store-invites">
              {team.invites.map((i) => (
                <li
                  key={i.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-sm"
                >
                  <span>{t('team.pending', { date: dateTime(i.expiresAt) })}</span>
                  <ActionButton
                    action={revokeInviteAction.bind(null, i.id)}
                    label={t('team.revoke')}
                  />
                </li>
              ))}
            </ul>
          ) : null}
          <InviteForm disabled={team.seats.used >= team.seats.limit} />
          {team.seats.limit === 0 ? (
            <p className="text-xs text-muted-foreground">{t('team.needPlan')}</p>
          ) : null}
        </Section>
      ) : null}

      {activity && (activity.items.length > 0 || page > 0) ? (
        <Section title={t('activity.title')} description={t('activity.description')}>
          <ul className="flex flex-col divide-y divide-border" data-testid="store-activity">
            {activity.items.map((item) => {
              const target = activityTarget(item.action, item.target);
              const label = isActivityAction(item.action)
                ? t(`activity.actions.${activityKey(item.action)}`)
                : item.action;
              return (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                  data-testid="store-activity-item"
                  data-action={item.action}
                >
                  <span>
                    <span className="font-medium">{item.actor.name ?? t('team.unnamed')}</span>
                    {' · '}
                    {target?.kind === 'listing' ? (
                      <Link
                        href={{ pathname: '/post-listing/[id]', params: { id: target.id } }}
                        className="text-primary hover:underline"
                      >
                        {label}
                      </Link>
                    ) : target?.kind === 'conversation' ? (
                      <Link
                        href={{ pathname: '/messages/[id]', params: { id: target.id } }}
                        className="text-primary hover:underline"
                      >
                        {label}
                      </Link>
                    ) : (
                      label
                    )}
                  </span>
                  <span className="text-xs text-muted-foreground">{dateTime(item.createdAt)}</span>
                </li>
              );
            })}
          </ul>
          <div className="flex gap-3 text-sm">
            {page > 0 ? (
              <Link
                href={{ pathname: '/account/store', query: { activity: String(page - 1) } }}
                className="text-primary hover:underline"
              >
                {t('activity.newer')}
              </Link>
            ) : null}
            {activity.hasMore ? (
              <Link
                href={{ pathname: '/account/store', query: { activity: String(page + 1) } }}
                className="text-primary hover:underline"
              >
                {t('activity.older')}
              </Link>
            ) : null}
          </div>
        </Section>
      ) : null}

      {approved && mine.purchases.length > 0 ? (
        <Section title={t('purchases.title')}>
          <ul className="flex flex-col divide-y divide-border" data-testid="store-purchases">
            {mine.purchases.map((p) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                data-testid="store-purchase"
                data-status={p.status}
              >
                <span className="flex flex-col">
                  <span className="font-medium">
                    {t('purchases.line', { plan: tPlans(`${p.plan}.name`), months: p.months })}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {dateTime(p.createdAt)} · {t(`purchases.method.${p.method}`)}
                    {p.renewal ? ` · ${t('purchases.renewal')}` : ''}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="font-semibold">{money(p.amount)}</span>
                  <Badge tone={TONES[p.status]}>{t(`purchases.status.${p.status}`)}</Badge>
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {membershipsSection}
    </div>
  );
}
