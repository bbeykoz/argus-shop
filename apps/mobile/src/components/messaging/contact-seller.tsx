import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import type { PublicListing } from '../../lib/api/listing-types';
import { MESSAGE_MAX, QUICK_REPLIES } from '../../lib/messaging';
import { usePush } from '../../lib/push';
import { isBlocked } from '../../lib/standing';
import { useSession } from '../../lib/session';
import { SPACE } from '../../theme';
import { Chip } from '../chip';
import { Sheet } from '../search-sheets';
import { StandingNote } from '../standing-banner';
import { Button, Notice, TextField } from '../ui';

/** Yayındaki, başkasının ilanına yazılabilir. */
export function canContact(listing: PublicListing, meId: string | null): boolean {
  return listing.status === 'ACTIVE' && meId !== listing.seller.id;
}

/**
 * İlandan satıcıya ilk ileti (ADR-0073). Oturum yoksa giriş, telefon doğrulanmamışsa doğrulama
 * istenir (API de KYC 1 ister). Sohbet zaten varsa ileti ona eklenir; gönderince sohbet açılır.
 */
export function ContactSeller({ listing }: { readonly listing: PublicListing }) {
  const { t } = useTranslation();
  const { status, me, api } = useSession();
  const { suggest } = usePush();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  if (!canContact(listing, me?.id ?? null)) return null;

  const start = () => {
    if (status !== 'signedIn') {
      router.push('/login');
      return;
    }
    setError(null);
    setText((current) => current || t('messages.quick.available'));
    setOpen(true);
  };

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setSending(true);
    const result = await api.request<{ id: string }>('/v1/conversations', {
      method: 'POST',
      body: { listingId: listing.id, text: body },
    });
    setSending(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setOpen(false);
    setText('');
    suggest();
    router.push({ pathname: '/conversation/[id]', params: { id: result.data.id } });
  };

  const verified = me?.phoneVerified ?? false;
  const blocked = isBlocked(me?.status, 'startConversation');
  return (
    <>
      <Button label={t('messages.contactSend')} onPress={start} testID="listing-contact" />
      <Sheet
        visible={open}
        title={t('messages.contactTitle')}
        onClose={() => setOpen(false)}
        testID="contact-sheet"
      >
        {blocked ? (
          // Kısıtlı veya askıdaki hesap yeni sohbet başlatamaz (ADR-0075).
          <StandingNote />
        ) : verified ? (
          <>
            <View style={styles.chips}>
              {QUICK_REPLIES.BUYER.map((key) => {
                const reply = t(`messages.quick.${key}`);
                return (
                  <Chip
                    key={key}
                    label={reply}
                    active={text === reply}
                    onPress={() => setText(reply)}
                    testID={`contact-quick-${key}`}
                  />
                );
              })}
            </View>
            <TextField
              label={t('messages.placeholder')}
              value={text}
              onChangeText={setText}
              multiline
              maxLength={MESSAGE_MAX}
              error={error ?? undefined}
              testID="contact-text"
            />
            <Button
              label={t('messages.send')}
              onPress={() => void send()}
              busy={sending}
              disabled={text.trim() === ''}
              testID="contact-send"
            />
          </>
        ) : (
          <>
            <Notice tone="warning" testID="contact-phone-required">
              {t('messages.contactPhone')}
            </Notice>
            <Button
              label={t('messages.contactVerify')}
              onPress={() => {
                setOpen(false);
                router.push('/phone');
              }}
              testID="contact-verify-phone"
            />
          </>
        )}
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
});
