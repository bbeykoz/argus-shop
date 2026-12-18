import { useTranslation } from 'react-i18next';
import { Body, Screen } from './ui';

/** 9c–9f adımlarında doldurulacak sekmeler için yer tutucu. */
export function ComingSoon({ testID }: { readonly testID: string }) {
  const { t } = useTranslation();
  return (
    <Screen testID={testID}>
      <Body muted>{t('placeholder.body')}</Body>
    </Screen>
  );
}
