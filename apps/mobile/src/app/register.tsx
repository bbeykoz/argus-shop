import type { LegalDocumentType } from '@argus/types';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Body, Button, Checkbox, Notice, Screen, TextField } from '../components/ui';
import { formErrors, NO_ERRORS, type FormErrors } from '../lib/form';
import { openLegal } from '../lib/legal';
import { LIMITS } from '../lib/limits';
import { usePreferences } from '../lib/preferences';
import { useSession } from '../lib/session';

export default function Register() {
  const { t } = useTranslation();
  const session = useSession();
  const prefs = usePreferences();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS);

  const read = (type: LegalDocumentType) => {
    if (prefs.market) void openLegal(prefs.market, prefs.locale, type);
  };

  const readButton = (type: LegalDocumentType) => (
    <Button
      key={type}
      variant="link"
      label={t('auth.register.read', { document: t(`legal:types.${type}`) })}
      onPress={() => read(type)}
      testID={`register-read-${type}`}
    />
  );

  const submit = async () => {
    if (!acceptTerms) {
      setErrors({ fields: { acceptTerms: t('auth.register.termsRequired') } });
      return;
    }
    setBusy(true);
    setErrors(NO_ERRORS);
    const trimmedEmail = email.trim();
    const error = await session.register({
      displayName: displayName.trim(),
      email: trimmedEmail,
      password,
      acceptTerms,
      marketingOptIn,
    });
    setBusy(false);
    if (error) setErrors(formErrors(error, t));
    else router.replace({ pathname: '/verify-email', params: { email: trimmedEmail } });
  };

  return (
    <Screen testID="register-screen">
      {errors.message ? (
        <Notice tone="error" testID="register-error">
          {errors.message}
        </Notice>
      ) : null}
      <TextField
        label={t('auth.register.displayName')}
        value={displayName}
        onChangeText={setDisplayName}
        autoComplete="nickname"
        maxLength={LIMITS.displayNameMaxLength}
        error={errors.fields.displayName}
        testID="register-name"
      />
      <Body muted>{t('auth.register.displayNameHint')}</Body>
      <TextField
        label={t('auth.register.email')}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
        maxLength={LIMITS.emailMaxLength}
        error={errors.fields.email}
        testID="register-email"
      />
      <TextField
        label={t('auth.register.password')}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        error={errors.fields.password}
        testID="register-password"
      />
      <Body muted>{t('auth.register.passwordHint', { min: LIMITS.passwordMinLength })}</Body>
      <Checkbox
        checked={acceptTerms}
        onChange={setAcceptTerms}
        accessibilityLabel={t('auth.register.acceptTerms')}
        label={<Body>{t('auth.register.acceptTerms')}</Body>}
        error={errors.fields.acceptTerms}
        testID="register-terms"
      />
      {readButton('TERMS')}
      {readButton('PRIVACY_NOTICE')}
      <Checkbox
        checked={marketingOptIn}
        onChange={setMarketingOptIn}
        accessibilityLabel={t('auth.register.marketing')}
        label={<Body>{t('auth.register.marketing')}</Body>}
        testID="register-marketing"
      />
      {readButton('MARKETING_CONSENT')}
      <Button
        label={t('auth.register.submit')}
        onPress={() => void submit()}
        busy={busy}
        disabled={!displayName || !email || !password}
        testID="register-submit"
      />
      <Button
        label={t('auth.register.login')}
        variant="link"
        onPress={() => router.replace('/login')}
      />
    </Screen>
  );
}
