import {
  DESCRIPTION_MAX,
  DESCRIPTION_MIN,
  NEIGHBORHOOD_MAX,
  TITLE_MAX,
  TITLE_MIN,
} from '@argus/types';
import { useTranslation } from 'react-i18next';
import type { Issues } from '../../lib/quick-listing';

const LIMITS = {
  titleMin: TITLE_MIN,
  titleMax: TITLE_MAX,
  descriptionMin: DESCRIPTION_MIN,
  descriptionMax: DESCRIPTION_MAX,
  neighborhoodMax: NEIGHBORHOOD_MAX,
};

/**
 * Adım sorunlarının metni. İstemci denetimi `sell.errors.*` anahtarı, API'nin alan hatası
 * `api.<zod kodu>` olarak gelir (`validation.*`).
 */
export function useIssueText(issues: Issues) {
  const { t } = useTranslation();
  return (field: string): string | undefined => {
    const key = issues[field];
    if (!key) return undefined;
    if (key.startsWith('api.')) {
      return t(`validation.${key.slice(4)}`, { defaultValue: t('validation.default') });
    }
    return t(`sell.errors.${key}`, LIMITS);
  };
}
