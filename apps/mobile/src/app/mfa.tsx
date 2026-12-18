import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Body, Button, Notice, Screen, TextField } from '../components/ui';
import { formErrors, NO_ERRORS, type FormErrors } from '../lib/form';
import { useSession } from '../lib/session';

/** Girişin ikinci adımı: TOTP kodu veya yedek kod (`abcde-23456`). */
export default function Mfa() {
  const { t } = useTranslation();
  const session = useSession();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS);

  // Bekleyen 2FA yoksa (ör. uygulama yeniden açıldı) bu ekranın anlamı yok.
  useEffect(() => {
    if (!session.mfaPending) router.back();
  }, [session.mfaPending]);

  const submit = async () => {
    setBusy(true);
    setErrors(NO_ERRORS);
    const outcome = await session.completeMfa(code.trim());
    setBusy(false);
    if (outcome.kind === 'error') setErrors(formErrors(outcome.error, t));
  };

  const cancel = () => {
    session.cancelMfa();
  };

  return (
    <Screen testID="mfa-screen">
      <Body muted>{t('auth.mfa.body')}</Body>
      {errors.message ? (
        <Notice tone="error" testID="mfa-error">
          {errors.message}
        </Notice>
      ) : null}
      <TextField
        label={t('auth.mfa.code')}
        value={code}
        onChangeText={setCode}
        autoCapitalize="none"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={20}
        error={errors.fields.code}
        onSubmitEditing={() => void submit()}
        testID="mfa-code"
      />
      <Button
        label={t('auth.mfa.submit')}
        onPress={() => void submit()}
        busy={busy}
        disabled={code.trim().length < 6}
        testID="mfa-submit"
      />
      <Button label={t('auth.mfa.cancel')} variant="link" onPress={cancel} />
    </Screen>
  );
}
