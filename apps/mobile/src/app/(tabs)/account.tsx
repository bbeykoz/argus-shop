import type { Locale, Market } from '@argus/types';
import { listMarketConfigs } from '@argus/config';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { StandingBanner } from '../../components/standing-banner';
import { Body, Button, Card, Heading, Notice, Screen, Title, Toggle } from '../../components/ui';
import { authenticate, biometricAvailable } from '../../lib/biometric';
import { dateText } from '../../lib/format';
import { openLegal } from '../../lib/legal';
import { marketLocales } from '../../lib/market';
import { usePreferences } from '../../lib/preferences';
import { useRealtime } from '../../lib/realtime';
import { useSession } from '../../lib/session';
import { MIN_TOUCH, RADIUS, SPACE, TYPE, usePalette } from '../../theme';

const LEGAL_LINKS = ['TERMS', 'PRIVACY_NOTICE', 'COOKIE_POLICY', 'PROHIBITED_ITEMS'] as const;

export default function AccountTab() {
  const session = useSession();
  return (
    <Screen testID="account-screen">
      {session.status === 'signedIn' ? <SignedIn /> : <Guest />}
      <Settings />
    </Screen>
  );
}

function Guest() {
  const { t } = useTranslation();
  return (
    <Card>
      <Body>{t('account.guest')}</Body>
      <Button
        label={t('account.login')}
        onPress={() => router.push('/login')}
        testID="account-login"
      />
      <Button
        label={t('account.register')}
        variant="secondary"
        onPress={() => router.push('/register')}
        testID="account-register"
      />
    </Card>
  );
}

function SignedIn() {
  const { notifications } = useRealtime();
  const { t } = useTranslation();
  const session = useSession();
  const me = session.me;
  if (!me) {
    return (
      <Card>
        <Notice tone="error">{t('account.loadError')}</Notice>
        <Button
          label={t('account.retry')}
          variant="secondary"
          onPress={() => void session.reloadMe()}
        />
      </Card>
    );
  }
  const phoneStatus = !me.phone
    ? t('account.phone.none')
    : me.phoneVerified
      ? t('account.phone.verified')
      : t('account.phone.unverified');
  return (
    <>
      <StandingBanner />
      <PendingDeletion />
      <Reconsent />
      <Card>
        <Title>{me.displayName ?? me.email}</Title>
        <Body muted testID="account-email">
          {me.email}
        </Body>
        {me.emailVerified ? null : <Notice tone="warning">{t('account.emailUnverified')}</Notice>}
        <Row label={t('account.phone.label')} value={phoneStatus} testID="account-phone" />
        {me.phoneVerified ? null : (
          <Button
            label={t('account.phone.verify')}
            variant="secondary"
            onPress={() => router.push('/phone')}
            testID="account-verify-phone"
          />
        )}
        <Row
          label={t('account.twoFactor.label')}
          value={me.twoFactorEnabled ? t('account.twoFactor.on') : t('account.twoFactor.off')}
        />
      </Card>
      <Button
        label={t('myListings.title')}
        variant="secondary"
        onPress={() => router.push('/my-listings')}
        testID="account-my-listings"
      />
      <Button
        label={t('favorites.title')}
        variant="secondary"
        onPress={() => router.push('/favorites')}
        testID="account-favorites"
      />
      <Button
        label={t('savedSearches.title')}
        variant="secondary"
        onPress={() => router.push('/saved-searches')}
        testID="account-saved-searches"
      />
      <Button
        label={
          notifications > 0
            ? t('notifications:page.bell', { count: notifications })
            : t('notifications:page.title')
        }
        variant="secondary"
        onPress={() => router.push('/notifications')}
        testID="account-notifications"
      />
      <Button
        label={t('notifications:settings.title')}
        variant="secondary"
        onPress={() => router.push('/notification-settings')}
        testID="account-notification-settings"
      />
    </>
  );
}

/** Hesap silme bekleme süresindeyse tarih ve iptal düğmesi (ADR-0084). */
function PendingDeletion() {
  const { t } = useTranslation();
  const session = useSession();
  const prefs = usePreferences();
  const [busy, setBusy] = useState(false);
  const me = session.me;
  if (!me?.deletionScheduledFor) return null;

  const cancel = async () => {
    setBusy(true);
    await session.api.request('/v1/me/delete/cancel', { method: 'POST' });
    await session.reloadMe();
    setBusy(false);
  };

  return (
    <Notice tone="warning" testID="account-deletion-pending">
      <Body>
        {t('deleteAccount.pending', {
          date: dateText(me.deletionScheduledFor, prefs.locale, me.market),
        })}
      </Body>
      <Button
        label={t('deleteAccount.cancel')}
        variant="secondary"
        onPress={() => void cancel()}
        busy={busy}
        testID="account-deletion-cancel"
      />
    </Notice>
  );
}

/** Kullanıcı Sözleşmesi yeni sürümü yeniden onay istiyorsa (ADR-0066). */
function Reconsent() {
  const { t } = useTranslation();
  const session = useSession();
  const prefs = usePreferences();
  const [busy, setBusy] = useState(false);
  const pending = session.me?.pendingConsents ?? [];
  const first = pending[0];
  if (!first || !session.me) return null;
  const market = session.me.market;

  const accept = async () => {
    setBusy(true);
    await session.api.request('/v1/me/legal/accept', { method: 'POST', body: { types: pending } });
    await session.reloadMe();
    setBusy(false);
  };

  return (
    <Notice tone="warning" testID="account-reconsent">
      <Heading>{t('reconsent.title')}</Heading>
      <Body>{t('reconsent.body')}</Body>
      <Button
        label={t('reconsent.read')}
        variant="link"
        onPress={() => void openLegal(market, prefs.locale, first)}
      />
      <Button
        label={t('reconsent.accept')}
        onPress={() => void accept()}
        busy={busy}
        testID="account-reconsent-accept"
      />
    </Notice>
  );
}

function Settings() {
  const { t } = useTranslation();
  const session = useSession();
  const prefs = usePreferences();
  const signedIn = session.status === 'signedIn';
  const market = session.me?.market ?? prefs.market ?? prefs.suggestedMarket;
  const palette = usePalette();
  const [bioError, setBioError] = useState(false);

  const toggleBiometric = async (on: boolean) => {
    setBioError(false);
    if (!on) {
      await prefs.setBiometric(false);
      return;
    }
    if (!(await biometricAvailable())) {
      setBioError(true);
      return;
    }
    const ok = await authenticate({
      promptMessage: t('lock.prompt'),
      cancelLabel: t('lock.cancel'),
    });
    if (ok) await prefs.setBiometric(true);
  };

  return (
    <>
      <Card>
        <Heading>{t('settings.title')}</Heading>
        <Text style={[TYPE.label, { color: palette.foreground }]}>{t('settings.market')}</Text>
        {signedIn ? (
          <>
            <Body testID="settings-market">{t(`common:market.${market}`)}</Body>
            <Body muted>{t('settings.marketLocked')}</Body>
          </>
        ) : (
          <Choices
            options={listMarketConfigs().map((config) => config.code)}
            selected={market}
            label={(code: Market) => t(`common:market.${code}`)}
            onSelect={(code) => void prefs.chooseMarket(code)}
            testID="settings-market"
          />
        )}
        <Text style={[TYPE.label, { color: palette.foreground }]}>{t('settings.language')}</Text>
        <Choices
          options={marketLocales(market)}
          selected={prefs.locale}
          label={(locale: Locale) => t(`common:language.${locale}`)}
          onSelect={(locale) => void session.changeLocale(locale)}
          testID="settings-language"
        />
        {signedIn ? (
          <>
            <Toggle
              label={t('settings.biometric')}
              value={prefs.biometric}
              onChange={(on) => void toggleBiometric(on)}
              testID="settings-biometric"
            />
            {bioError ? <Notice tone="warning">{t('settings.biometricUnavailable')}</Notice> : null}
          </>
        ) : null}
      </Card>
      <Card>
        <Heading>{t('settings.legal')}</Heading>
        {LEGAL_LINKS.map((type) => (
          <Button
            key={type}
            label={t(`legal:types.${type}`)}
            variant="link"
            onPress={() => void openLegal(market, prefs.locale, type)}
          />
        ))}
      </Card>
      {signedIn ? (
        <>
          <Button
            label={t('settings.logout')}
            variant="danger"
            onPress={() => void session.logout()}
            testID="settings-logout"
          />
          {session.me && !session.me.deletionScheduledFor ? (
            <Button
              label={t('deleteAccount.title')}
              variant="link"
              onPress={() => router.push('/delete-account')}
              testID="settings-delete-account"
            />
          ) : null}
        </>
      ) : null}
    </>
  );
}

function Row({
  label,
  value,
  testID,
}: {
  readonly label: string;
  readonly value: string;
  readonly testID?: string;
}) {
  const palette = usePalette();
  return (
    <View style={styles.row}>
      <Text style={[TYPE.label, { color: palette.foreground }]}>{label}</Text>
      <Text testID={testID} style={[TYPE.small, styles.value, { color: palette.mutedForeground }]}>
        {value}
      </Text>
    </View>
  );
}

function Choices<T extends string>({
  options,
  selected,
  label,
  onSelect,
  testID,
}: {
  readonly options: readonly T[];
  readonly selected: T;
  readonly label: (value: T) => string;
  readonly onSelect: (value: T) => void;
  readonly testID: string;
}) {
  const palette = usePalette();
  return (
    <View accessibilityRole="radiogroup" style={styles.choices} testID={testID}>
      {options.map((option) => {
        const active = option === selected;
        return (
          <Pressable
            key={option}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(option)}
            testID={`${testID}-${option}`}
            style={[
              styles.chip,
              {
                backgroundColor: active ? palette.primary : palette.card,
                borderColor: active ? palette.primary : palette.input,
              },
            ]}
          >
            <Text
              style={[
                TYPE.label,
                { color: active ? palette.primaryForeground : palette.foreground },
              ]}
            >
              {label(option)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: SPACE.md },
  value: { flexShrink: 1, textAlign: 'right' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
  chip: {
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    paddingHorizontal: SPACE.lg,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
});
