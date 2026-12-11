import { Alert, Badge } from '@argus/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Section } from '../../../../components/page-shell';
import { PenaltyAppealForm } from '../../../../components/penalties/appeal-form';
import { penaltyState } from '../../../../lib/penalties';
import { bannerKey, standingOf } from '../../../../lib/standing';
import { pageContext } from '../../../../server/context';
import { loadMyPenalties } from '../../../../server/penalties';
import { requireUser } from '../../../../server/require-user';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('web.penalties');
  return { title: t('title'), robots: { index: false } };
}

const TONES = { active: 'accent', ended: 'neutral', revoked: 'trust' } as const;

/**
 * Yaptırımlar (Faz 7h, ADR-0048/0051): hesap durumu, her yaptırımın gerekçesi (DSA md. 17),
 * etkisi ve itiraz (DSA md. 20). Askıdaki ve kapatılan hesap da bu sayfayı kullanır.
 */
export default async function PenaltiesPage() {
  await requireUser('/account/penalties');
  const t = await getTranslations('web.penalties');
  const tStanding = await getTranslations('web.standing');
  const tp = await getTranslations('penalties');
  const { dateTime } = await pageContext();
  const data = await loadMyPenalties();
  const standing = standingOf(data?.status);

  return (
    <Section title={t('title')} description={t('description')}>
      {standing && data ? (
        <Alert tone="warning" data-testid="penalties-status">
          {tStanding(`banner.${bannerKey(standing, data.until)}` as 'banner.restricted', {
            date: data.until ? dateTime(data.until) : '',
          })}
        </Alert>
      ) : null}
      {!data || data.items.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="penalties-empty">
          {t('empty')}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-border" data-testid="penalties">
          {data.items.map((item) => {
            const state = penaltyState(item);
            return (
              <li key={item.id} className="flex flex-col gap-2 py-4" data-testid="penalty">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={TONES[state]}>{t(`state.${state}`)}</Badge>
                  <span className="font-semibold">{tp(`levels.${item.level}`)}</span>
                  <span className="text-sm text-muted-foreground">
                    {tp(`reasons.${item.reason}` as 'reasons.OTHER')}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {[
                    t('issued', { date: dateTime(item.createdAt) }),
                    item.endsAt ? t('ends', { date: dateTime(item.endsAt) }) : null,
                    item.automated ? t('automated') : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-medium text-muted-foreground">
                    {t('statement')}
                  </span>
                  <p className="whitespace-pre-line text-sm" data-testid="penalty-statement">
                    {item.statement}
                  </p>
                </div>
                {state === 'active' ? (
                  <p className="text-sm">{tp(`effects.${item.level}`)}</p>
                ) : null}
                {item.appeal ? (
                  <div className="flex flex-col gap-1 rounded-md bg-muted p-3 text-sm">
                    <span className="font-medium" data-testid="penalty-appeal-status">
                      {tp(`appealStatus.${item.appeal.status}`)}
                    </span>
                    <p className="whitespace-pre-line">{item.appeal.statement}</p>
                    {item.appeal.decisionNote ? (
                      <p className="whitespace-pre-line text-muted-foreground">
                        {t('decisionNote', { note: item.appeal.decisionNote })}
                      </p>
                    ) : null}
                  </div>
                ) : item.canAppeal ? (
                  <div className="flex flex-col gap-1">
                    <p className="text-xs text-muted-foreground">
                      {t('appealUntil', { date: dateTime(item.appealUntil) })}
                    </p>
                    <PenaltyAppealForm penaltyId={item.id} />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}
