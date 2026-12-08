import { Badge } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { flagCodeKey, type FlagSource } from '../../lib/moderation';

/** İşaret rozetleri: kaynak ve neden (ör. "İlan metni · Silah ve mühimmat"). */
export async function FlagBadges({
  flags,
}: {
  readonly flags: readonly { readonly source: FlagSource; readonly code: string }[];
}) {
  const t = await getTranslations();
  return (
    <div className="flex flex-wrap gap-1">
      {flags.map((flag) => (
        <Badge key={`${flag.source}-${flag.code}`} tone="accent">
          {t(`moderation.flagSources.${flag.source}`)}
          {' · '}
          {t(flagCodeKey(flag.code) as 'moderation.reasons.OTHER')}
        </Badge>
      ))}
    </div>
  );
}
