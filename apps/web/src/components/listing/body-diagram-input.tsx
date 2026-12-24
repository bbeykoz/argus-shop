'use client';

import { BODY_PARTS, type BodyPartId } from '@argus/config';
import { useTranslations } from 'next-intl';
import type { FormValue } from '@argus/types';
import { bodyStates, nextBodyState } from '../../lib/body-parts';
import { BodyDiagram } from './body-diagram';
import { bodyDiagramLabels } from './body-diagram-labels';

/**
 * Sihirbazda boya/değişen işaretleme: parçaya tıkladıkça durum değişir; değerler parça
 * alanlarına (`bodyHood` …) yazılır. Boş bırakılan parça "belirtilmemiş" kalır.
 */
export function BodyDiagramInput({
  values,
  onChange,
}: {
  readonly values: Readonly<Record<string, FormValue>>;
  readonly onChange: (key: string, value: FormValue) => void;
}) {
  const t = useTranslations('web.body');
  const keyOf = new Map(BODY_PARTS.map((p) => [p.part, p.key]));
  const toggle = (part: BodyPartId) => {
    const key = keyOf.get(part)!;
    const current = values[key];
    onChange(key, nextBodyState(typeof current === 'string' ? current : ''));
  };
  return (
    <fieldset className="flex flex-col gap-2" data-testid="body-input">
      <legend className="text-sm font-medium">{t('title')}</legend>
      <p className="text-xs text-muted-foreground">{t('hint')}</p>
      <BodyDiagram states={bodyStates(values)} labels={bodyDiagramLabels(t)} onToggle={toggle} />
    </fieldset>
  );
}
