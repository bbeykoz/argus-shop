import type { NextSellerLevel, SellerLevel, SellerLevelRule } from '@argus/config';
import { cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Section } from '../page-shell';

/** Madalyanın yüzü, kenarı ve kurdelesi. Anlamı yanındaki yazı taşır, renk değil. */
const METAL: Readonly<Record<SellerLevel, readonly [face: string, edge: string, ribbon: string]>> =
  {
    bronze: ['#d08a4e', '#8a4b1f', '#b45309'],
    silver: ['#cbd5e1', '#64748b', '#475569'],
    gold: ['#facc15', '#a16207', '#dc2626'],
    diamond: ['#7dd3fc', '#1d4ed8', '#6d28d9'],
  };

/** Seviye madalyası; `label` verilmezse süs sayılır. */
export function LevelMedal({
  level,
  size = 18,
  label,
  muted = false,
}: {
  readonly level: SellerLevel;
  readonly size?: number;
  readonly label?: string;
  /** Henüz ulaşılmamış basamak. */
  readonly muted?: boolean;
}) {
  const [face, edge, ribbon] = METAL[level];
  return (
    <svg
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={cn('inline-block shrink-0', muted && 'opacity-40 grayscale')}
      data-testid={label ? 'level-medal' : undefined}
      data-level={level}
    >
      <path d="M7 1h4l2.5 7-3.5 2z" fill={ribbon} />
      <path d="M17 1h-4l-2.5 7 3.5 2z" fill={ribbon} fillOpacity={0.75} />
      <circle cx="12" cy="15" r="8" fill={edge} />
      <circle cx="12" cy="15" r="6.4" fill={face} />
      {level === 'diamond' ? (
        <path d="M9.4 11.8h5.2l1.9 2.4-4.5 4.9-4.5-4.9z" fill="#fff" fillOpacity={0.95} />
      ) : (
        <path
          d="M12 10.6l1.35 2.75 3.05.45-2.2 2.15.5 3.05L12 17.55 9.3 19l.5-3.05-2.2-2.15 3.05-.45z"
          fill="#fff"
          fillOpacity={0.95}
        />
      )}
    </svg>
  );
}

/** "Altın satıcı · 1.250 satış": seviyesi ve satışı olmayan satıcıda hiçbir şey çizilmez. */
export async function SellerLevelBadge({
  level,
  sales,
  className,
}: {
  readonly level: SellerLevel | null;
  readonly sales: number;
  readonly className?: string;
}) {
  if (!level && sales === 0) return null;
  const t = await getTranslations('web.sellerLevel');
  return (
    <p
      className={cn(
        'inline-flex w-fit flex-wrap items-center gap-x-1.5 rounded-full border border-border bg-muted px-2.5 py-1 text-xs',
        className,
      )}
      data-testid="seller-level"
      data-level={level ?? 'none'}
    >
      {level ? (
        <>
          <LevelMedal level={level} />
          <span className="font-bold">{t(`levels.${level}`)}</span>
          <span aria-hidden>·</span>
        </>
      ) : null}
      <span>{t('sales', { count: sales })}</span>
    </p>
  );
}

/** Satış özetindeki seviye yolu: basamaklar, bulunulan yer ve bir üst seviyeye kalanlar. */
export async function SellerLevelPath({
  level,
  sales,
  next,
  rules,
  windowDays,
}: {
  readonly level: SellerLevel | null;
  readonly sales: number;
  readonly next: NextSellerLevel | null;
  readonly rules: readonly SellerLevelRule[];
  readonly windowDays: number;
}) {
  if (rules.length === 0) return null;
  const t = await getTranslations('web.sellerLevel');
  const reached = rules.findIndex((rule) => rule.level === level);
  const share = next ? Math.min(1, sales / next.minSales) : 1;
  return (
    <Section title={t('title')} description={t('rules', { days: windowDays })}>
      <ol className="grid grid-cols-4 gap-2" data-testid="level-path">
        {rules.map((rule, i) => (
          <li
            key={rule.level}
            aria-current={rule.level === level ? 'step' : undefined}
            className={cn(
              'flex flex-col items-center gap-1 rounded-2xl border p-2 text-center sm:p-3',
              rule.level === level ? 'border-accent bg-accent/10' : 'border-border bg-card',
            )}
          >
            <LevelMedal level={rule.level} size={44} muted={i > reached} />
            <span className="text-xs font-bold sm:text-sm">{t(`short.${rule.level}`)}</span>
            <span className="text-[0.7rem] leading-tight text-muted-foreground sm:text-xs">
              {t('from', { count: rule.minSales })}
            </span>
          </li>
        ))}
      </ol>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold" data-testid="level-next">
          {!next
            ? t('top')
            : next.missingSales > 0
              ? t('next', { level: t(`levels.${next.level}`), count: next.missingSales })
              : t('almost', { level: t(`levels.${next.level}`) })}
        </p>
        {next ? (
          <div aria-hidden className="h-2 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-600"
              style={{ width: `${Math.max(3, Math.round(share * 100))}%` }}
            />
          </div>
        ) : null}
        {next?.successRate || next?.rating ? (
          <ul
            className="flex flex-col gap-1 text-sm text-muted-foreground"
            data-testid="level-todo"
          >
            {next.successRate ? (
              <li>{t('needSuccess', { days: windowDays, rate: next.successRate })}</li>
            ) : null}
            {next.rating ? <li>{t('needRating', { value: next.rating })}</li> : null}
          </ul>
        ) : null}
      </div>
    </Section>
  );
}
