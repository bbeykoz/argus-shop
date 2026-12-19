import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { HandoverCode } from '../../lib/api/order-types';
import { normalizeHandoverCode } from '../../lib/orders';
import { SPACE, TYPE, usePalette } from '../../theme';
import { Body, Button, Card, Heading, Notice, TextField } from '../ui';

/**
 * Satıcının buluşmada gösterdiği teslim kodu (ADR-0033, ADR-0075): QR ve 6 haneli PIN. Kod tek
 * kullanımlık; deneme hakkı bitince yeni kod üretilir.
 */
/** PIN üçerli gruplanır (okunması kolay). */
const groupPin = (pin: string) => pin.replace(/(\d{3})(\d{3})/, '$1 $2');

export function HandoverCodeCard({
  code,
  busy,
  onRotate,
}: {
  readonly code: HandoverCode;
  readonly busy: boolean;
  readonly onRotate: () => void;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  return (
    <Card>
      <View style={styles.center} testID="handover-code">
        <Heading>{t('orders.handover.sellerTitle')}</Heading>
        <Body muted>{t('orders.handover.sellerHint')}</Body>
        <View
          style={[styles.qr, { backgroundColor: '#ffffff' }]}
          accessibilityLabel={t('orders.handover.qrLabel')}
        >
          <QRCode value={code.qr} size={200} />
        </View>
        <Text
          style={[TYPE.title, styles.pin, { color: palette.foreground }]}
          selectable
          testID="handover-pin"
        >
          {groupPin(code.pin)}
        </Text>
        <Body muted>{t('orders.handover.attemptsLeft', { count: code.attemptsLeft })}</Body>
        <Button
          label={t('orders.handover.rotate')}
          variant="secondary"
          onPress={onRotate}
          busy={busy}
          testID="handover-rotate"
        />
      </View>
    </Card>
  );
}

/** Alıcı satıcının QR kodunu okutur ya da 6 haneli kodu yazar; doğruysa ödeme satıcıya geçer. */
export function HandoverEntry({
  busy,
  error,
  onSubmit,
}: {
  readonly busy: boolean;
  readonly error: string | null;
  readonly onSubmit: (code: string) => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [scanning, setScanning] = useState(false);

  const submit = (raw: string) => {
    const code = normalizeHandoverCode(raw);
    if (!code) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    onSubmit(code);
  };

  return (
    <Card>
      <View style={styles.gap} testID="handover-entry">
        <Heading>{t('orders.handover.buyerTitle')}</Heading>
        <Body muted>{t('orders.handover.buyerHint')}</Body>
        <Button
          label={t('orders.handover.scan')}
          variant="secondary"
          onPress={() => setScanning(true)}
          testID="handover-scan"
        />
        <TextField
          label={t('orders.handover.pinLabel')}
          value={value}
          onChangeText={(next) => {
            setValue(next);
            setInvalid(false);
          }}
          keyboardType="number-pad"
          maxLength={7}
          error={invalid ? t('orders.handover.invalidCode') : undefined}
          testID="handover-pin-input"
        />
        {error ? (
          <Notice tone="error" testID="handover-error">
            {error}
          </Notice>
        ) : null}
        <Button
          label={t('orders.handover.submit')}
          onPress={() => submit(value)}
          busy={busy}
          testID="handover-submit"
        />
      </View>
      <QrScanner
        visible={scanning}
        onClose={() => setScanning(false)}
        onScanned={(data) => {
          setScanning(false);
          submit(data);
        }}
      />
    </Card>
  );
}

/** Kamerayla teslim QR'ı okutma (yalnızca QR; ilk geçerli okuma kullanılır). */
function QrScanner({
  visible,
  onClose,
  onScanned,
}: {
  readonly visible: boolean;
  readonly onClose: () => void;
  readonly onScanned: (data: string) => void;
}) {
  const { t } = useTranslation();
  const palette = usePalette();
  const [permission, requestPermission] = useCameraPermissions();
  const done = useRef(false);
  if (!visible) {
    done.current = false;
    return null;
  }
  const granted = permission?.granted === true;
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView
        style={[styles.scanner, { backgroundColor: palette.background }]}
        testID="qr-scanner"
      >
        <Heading>{t('orders.app.scanTitle')}</Heading>
        {granted ? (
          <CameraView
            style={styles.camera}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => {
              if (done.current || !normalizeHandoverCode(data)) return;
              done.current = true;
              onScanned(data);
            }}
            testID="qr-camera"
          />
        ) : permission && !permission.canAskAgain ? (
          <Notice tone="warning" testID="qr-denied">
            {t('orders.app.cameraDenied')}
          </Notice>
        ) : (
          <Button
            label={t('orders.handover.scan')}
            onPress={() => void requestPermission()}
            testID="qr-permission"
          />
        )}
        <Button
          label={t('orders.handover.stopScan')}
          variant="link"
          onPress={onClose}
          testID="qr-close"
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', gap: SPACE.md },
  gap: { gap: SPACE.md },
  qr: { padding: SPACE.md, borderRadius: 8 },
  pin: { letterSpacing: 4, fontVariant: ['tabular-nums'] },
  scanner: { flex: 1, padding: SPACE.lg, gap: SPACE.md },
  camera: { flex: 1, borderRadius: 12, overflow: 'hidden' },
});
