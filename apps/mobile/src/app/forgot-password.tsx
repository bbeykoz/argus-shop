import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Body, Button, Notice, Screen, TextField } from '../components/ui';
import { formErrors, NO_ERRORS, type FormErrors } from '../lib/form';
import { LIMITS } from '../lib/limits';
import { useSession } from '../lib/session';

/** Sıfırlama bağlantısı e-postayla gelir; yeni şifre sitede belirlenir. */
export default function ForgotPassword() {
  const { t } = useTranslation();
  const { api } = useSession();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS);

  const submit = async () => {
    setBusy(true);
    setErrors(NO_ERRORS);
    const result = await api.request('/v1/auth/password/forgot', {
      method: 'POST',
      auth: false,
      body: { email: email.trim() },
    });
    setBusy(false);
    if (result.ok) setSent(true);
    else setErrors(formErrors(result.error, t));
  };

  return (
    <Screen testID="forgot-screen">
      <Body muted>{t('auth.forgot.body')}</Body>
      {sent ? (
        <Notice tone="success" testID="forgot-sent">
          {t('auth.forgot.sent')}
        </Notice>
      ) : null}
      {errors.message ? <Notice tone="error">{errors.message}</Notice> : null}
      <TextField
        label={t('auth.forgot.email')}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        maxLength={LIMITS.emailMaxLength}
        error={errors.fields.email}
        testID="forgot-email"
      />
      <Button
        label={t('auth.forgot.submit')}
        onPress={() => void submit()}
        busy={busy}
        disabled={!email}
        testID="forgot-submit"
      />
    </Screen>
  );
}
