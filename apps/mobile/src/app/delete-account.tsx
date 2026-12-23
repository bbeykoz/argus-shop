import { getMarketConfig } from '@argus/config';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';
import { Body, Button, Checkbox, Notice, Screen, TextField } from '../components/ui';
import { formErrors, NO_ERRORS, type FormErrors } from '../lib/form';
import { dateText } from '../lib/format';
import { usePreferences } from '../lib/preferences';
import { useSession } from '../lib/session';

interface DeletionResult {
  readonly status: 'scheduled' | 'deleted';
  readonly scheduledFor: string;
}

/**
 * Uygulama içinden hesap silme (App Store 5.1.1(v), Google Play hesap silme şartı).
 * API tüm oturumları kapatır; cihazdaki oturum da silinir.
 */
export default function DeleteAccount() {
  const { t } = useTranslation();
  const session = useSession();
  const prefs = usePreferences();
  const me = session.me;
  const market = me?.market ?? prefs.market ?? prefs.suggestedMarket;
  const days = getMarketConfig(market).accountDeletionGraceDays;
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS);
  const [confirmError, setConfirmError] = useState(false);

  const submit = async () => {
    setErrors(NO_ERRORS);
    setConfirmError(!confirmed);
    if (!confirmed) return;
    setBusy(true);
    const trimmed = code.trim();
    const result = await session.api.request<DeletionResult>('/v1/me/delete', {
      method: 'POST',
      body: { password, ...(trimmed ? { code: trimmed } : {}) },
    });
    if (!result.ok) {
      setBusy(false);
      setErrors(formErrors(result.error, t));
      return;
    }
    const message =
      result.data.status === 'deleted'
        ? t('deleteAccount.deleted')
        : t('deleteAccount.scheduled', {
            date: dateText(result.data.scheduledFor, prefs.locale, market),
          });
    await session.logout();
    Alert.alert(t('deleteAccount.title'), message);
  };

  return (
    <Screen testID="delete-account-screen">
      {errors.message ? (
        <Notice tone="error" testID="delete-account-error">
          {errors.message}
        </Notice>
      ) : null}
      <Notice tone="warning">{t('deleteAccount.body', { days })}</Notice>
      <Body muted>{t('deleteAccount.keep')}</Body>
      <TextField
        label={t('deleteAccount.password')}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        error={errors.fields.password}
        testID="delete-account-password"
      />
      {me?.twoFactorEnabled ? (
        <TextField
          label={t('deleteAccount.code')}
          value={code}
          onChangeText={setCode}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={20}
          error={errors.fields.code}
          testID="delete-account-code"
        />
      ) : null}
      <Checkbox
        checked={confirmed}
        onChange={(next) => {
          setConfirmed(next);
          if (next) setConfirmError(false);
        }}
        label={<Body>{t('deleteAccount.confirm')}</Body>}
        accessibilityLabel={t('deleteAccount.confirm')}
        error={confirmError ? t('deleteAccount.confirmRequired') : undefined}
        testID="delete-account-confirm"
      />
      <Button
        label={t('deleteAccount.submit')}
        variant="danger"
        onPress={() => void submit()}
        busy={busy}
        disabled={password.length === 0}
        testID="delete-account-submit"
      />
    </Screen>
  );
}
