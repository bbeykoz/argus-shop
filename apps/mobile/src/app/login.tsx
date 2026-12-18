import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Notice, Screen, TextField } from '../components/ui';
import { formErrors, NO_ERRORS, type FormErrors } from '../lib/form';
import { LIMITS } from '../lib/limits';
import { useSession } from '../lib/session';

export default function Login() {
  const { t } = useTranslation();
  const session = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS);

  const submit = async () => {
    setBusy(true);
    setErrors(NO_ERRORS);
    const outcome = await session.login(email.trim(), password);
    setBusy(false);
    if (outcome.kind === 'error') setErrors(formErrors(outcome.error, t));
    else if (outcome.kind === 'mfa') router.push('/mfa');
    // Başarılı girişte ekran koruması (Stack.Protected) giriş ekranını kendisi kapatır.
  };

  return (
    <Screen testID="login-screen">
      {errors.message ? (
        <Notice tone="error" testID="login-error">
          {errors.message}
        </Notice>
      ) : null}
      <TextField
        label={t('auth.login.email')}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
        maxLength={LIMITS.emailMaxLength}
        error={errors.fields.email}
        testID="login-email"
      />
      <TextField
        label={t('auth.login.password')}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        error={errors.fields.password}
        onSubmitEditing={() => void submit()}
        testID="login-password"
      />
      <Button
        label={t('auth.login.submit')}
        onPress={() => void submit()}
        busy={busy}
        disabled={!email || !password}
        testID="login-submit"
      />
      <Button
        label={t('auth.login.forgot')}
        variant="link"
        onPress={() => router.push('/forgot-password')}
      />
      <Button
        label={t('auth.login.register')}
        variant="link"
        onPress={() => router.replace('/register')}
      />
    </Screen>
  );
}
