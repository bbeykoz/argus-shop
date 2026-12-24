import { BODY_PARTS, BODY_STATES, type BodyPartId, type BodyState } from '@argus/config';
import type { BodyDiagramLabels } from './body-diagram';

/** `web.body` çevirilerinden şema metinleri (sunucu ve istemci çeviricisiyle). */
export function bodyDiagramLabels(t: (key: string) => string): BodyDiagramLabels {
  return {
    title: t('title'),
    unknown: t('unknown'),
    parts: Object.fromEntries(BODY_PARTS.map(({ part }) => [part, t(`parts.${part}`)])) as Record<
      BodyPartId,
      string
    >,
    states: Object.fromEntries(BODY_STATES.map((s) => [s, t(`states.${s}`)])) as Record<
      BodyState,
      string
    >,
  };
}
