import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formErrors, NO_ERRORS, type FormErrors } from '../lib/form';
import { SAVED_SEARCH_NAME_MAX, savedSearchBody, suggestedSearchName } from '../lib/saved-searches';
import type { SearchFilters } from '../lib/search';
import { useSession } from '../lib/session';
import { Sheet } from './search-sheets';
import { Body, Button, Notice, TextField } from './ui';

/** "Aramayı kaydet": arama ekranının süzgeçleri bir adla kaydedilir. */
export function SaveSearchSheet({
  visible,
  filters,
  onClose,
}: {
  readonly visible: boolean;
  readonly filters: SearchFilters;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const session = useSession();
  const [name, setName] = useState('');
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  // Her açılışta güncel süzgeçlerden önerilen ad.
  useEffect(() => {
    if (!visible) return;
    setName(suggestedSearchName(filters));
    setErrors(NO_ERRORS);
    setSaved(false);
  }, [visible, filters]);

  const submit = async () => {
    setBusy(true);
    const result = await session.api.request('/v1/me/saved-searches', {
      method: 'POST',
      body: savedSearchBody(name, filters),
    });
    setBusy(false);
    if (result.ok) {
      setSaved(true);
      setErrors(NO_ERRORS);
    } else {
      setErrors(formErrors(result.error, t));
    }
  };

  return (
    <Sheet
      visible={visible}
      title={t('savedSearches.save')}
      onClose={onClose}
      testID="save-search-sheet"
    >
      {session.status !== 'signedIn' ? (
        <>
          <Body>{t('savedSearches.loginRequired')}</Body>
          <Button
            label={t('account.login')}
            onPress={() => {
              onClose();
              router.push('/login');
            }}
          />
        </>
      ) : saved ? (
        <>
          <Notice tone="success" testID="save-search-done">
            {t('savedSearches.saved')}
          </Notice>
          <Button label={t('search.close')} variant="secondary" onPress={onClose} />
        </>
      ) : (
        <>
          <TextField
            label={t('savedSearches.name')}
            value={name}
            onChangeText={setName}
            maxLength={SAVED_SEARCH_NAME_MAX}
            error={errors.fields.name}
            testID="save-search-name"
          />
          {filters.near ? <Body muted>{t('savedSearches.locationNote')}</Body> : null}
          {errors.message ? (
            <Notice tone="error" testID="save-search-error">
              {errors.message}
            </Notice>
          ) : null}
          <Button
            label={t('savedSearches.submit')}
            onPress={() => void submit()}
            disabled={busy || !name.trim()}
            testID="save-search-submit"
          />
        </>
      )}
    </Sheet>
  );
}
