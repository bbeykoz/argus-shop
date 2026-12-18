import { getMarketConfig } from '@argus/config';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Body, Button, Notice, Screen, TextField } from '../components/ui';
import { formErrors, NO_ERRORS, type FormErrors } from '../lib/form';
import { usePreferences } from '../lib/preferences';
import { useSession } from '../lib/session';

/** SMS OTP ile telefon doğrulama (KYC 1: ilan verebilmek için gerekir). */
export default function Phone() {
  const { t } = useTranslation();
  const session = useSession();
  const prefs = usePreferences();
  const market = session.me?.market ?? prefs.market ?? prefs.suggestedMarket;
  const [phone, setPhone] = useState(
    () => session.me?.phone ?? `${getMarketConfig(market).phoneCountryCode} `,
  );
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'number' | 'code'>('number');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS);

  const send = async () => {
    setBusy(true);
    setErrors(NO_ERRORS);
    const result = await session.api.request('/v1/me/phone', {
      method: 'POST',
      body: { phone: phone.trim() },
    });
    setBusy(false);
    if (result.ok) setStep('code');
    else setErrors(formErrors(result.error, t));
  };

  const verify = async () => {
    setBusy(true);
    setErrors(NO_ERRORS);
    const result = await session.api.request('/v1/me/phone/verify', {
      method: 'POST',
      body: { code: code.trim() },
    });
    if (result.ok) {
      await session.reloadMe();
      setBusy(false);
      router.back();
      return;
    }
    setBusy(false);
    setErrors(formErrors(result.error, t));
  };

  return (
    <Screen testID="phone-screen">
      {errors.message ? (
        <Notice tone="error" testID="phone-error">
          {errors.message}
        </Notice>
      ) : null}
      {step === 'number' ? (
        <>
          <Body muted>{t('phone.body')}</Body>
          <TextField
            label={t('phone.number')}
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            maxLength={32}
            error={errors.fields.phone}
            testID="phone-number"
          />
          <Button
            label={t('phone.send')}
            onPress={() => void send()}
            busy={busy}
            testID="phone-send"
          />
        </>
      ) : (
        <>
          <Notice tone="info" testID="phone-sent">
            {t('phone.sent', { phone: phone.trim() })}
          </Notice>
          <TextField
            label={t('phone.code')}
            value={code}
            onChangeText={(value) => setCode(value.replace(/\D/g, ''))}
            keyboardType="number-pad"
            autoComplete="sms-otp"
            textContentType="oneTimeCode"
            maxLength={6}
            error={errors.fields.code}
            testID="phone-code"
          />
          <Button
            label={t('phone.verify')}
            onPress={() => void verify()}
            busy={busy}
            disabled={code.length !== 6}
            testID="phone-verify"
          />
          <Button label={t('phone.resend')} variant="link" onPress={() => void send()} />
          <Button label={t('phone.change')} variant="link" onPress={() => setStep('number')} />
        </>
      )}
    </Screen>
  );
}
