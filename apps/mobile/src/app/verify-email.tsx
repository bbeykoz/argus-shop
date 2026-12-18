import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Body, Button, Notice, Screen } from '../components/ui';
import { formErrors } from '../lib/form';
import { useSession } from '../lib/session';

/** Kayıttan sonra: doğrulama bağlantısı e-postayla gelir (bağlantı sitede açılır). */
export default function VerifyEmail() {
  const { t } = useTranslation();
  const { api } = useSession();
  const { email = '' } = useLocalSearchParams<{ email?: string }>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const resend = async () => {
    setBusy(true);
    const result = await api.request('/v1/auth/verify-email/resend', {
      method: 'POST',
      auth: false,
      body: { email },
    });
    setBusy(false);
    setNotice(
      result.ok
        ? { tone: 'success', text: t('auth.verifyEmail.resent') }
        : { tone: 'error', text: formErrors(result.error, t).message ?? result.error.message },
    );
  };

  return (
    <Screen testID="verify-email-screen">
      <Body>{t('auth.verifyEmail.body', { email })}</Body>
      {notice ? (
        <Notice tone={notice.tone} testID="verify-email-notice">
          {notice.text}
        </Notice>
      ) : null}
      <Button
        label={t('auth.verifyEmail.login')}
        onPress={() => router.replace('/login')}
        testID="verify-email-login"
      />
      <Button
        label={t('auth.verifyEmail.resend')}
        variant="secondary"
        onPress={() => void resend()}
        busy={busy}
        disabled={!email}
      />
    </Screen>
  );
}
