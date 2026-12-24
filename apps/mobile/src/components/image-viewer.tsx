import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { SPACE, TYPE } from '../theme';

export interface ViewerImage {
  readonly uri: string;
}

/** En çok yakınlaştırma ve çift dokunuşun yakınlaştırması. */
export const MAX_ZOOM = 4;
export const DOUBLE_TAP_ZOOM = 2.5;

/**
 * Tam ekran fotoğraf görüntüleyici (ADR-0093): yana kaydırarak geçiş, iki parmakla ve çift
 * dokunuşla yakınlaştırma; yakınken sürükleyerek gezinme. İlan ve mesaj fotoğrafları kullanır.
 */
export function ImageViewer({
  images,
  index,
  onClose,
  testID = 'image-viewer',
}: {
  readonly images: readonly ViewerImage[];
  /** Açılacak fotoğraf; null ise kapalı. */
  readonly index: number | null;
  readonly onClose: () => void;
  readonly testID?: string;
}) {
  const { t } = useTranslation();
  const { width, height } = useWindowDimensions();
  const [current, setCurrent] = useState(index ?? 0);
  const [zoomed, setZoomed] = useState(false);
  const [opened, setOpened] = useState(index);
  if (index !== opened) {
    setOpened(index);
    setCurrent(index ?? 0);
    setZoomed(false);
  }

  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const page = Math.round(event.nativeEvent.contentOffset.x / width);
      if (page !== current && page >= 0 && page < images.length) setCurrent(page);
    },
    [current, images.length, width],
  );

  return (
    <Modal
      visible={index !== null}
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
      supportedOrientations={['portrait', 'landscape']}
    >
      <GestureHandlerRootView style={styles.root}>
        <View style={styles.root} testID={testID}>
          <FlatList
            data={images}
            horizontal
            pagingEnabled
            scrollEnabled={!zoomed && images.length > 1}
            initialScrollIndex={index ?? 0}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            keyExtractor={(item, i) => `${i}-${item.uri}`}
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={onScroll}
            renderItem={({ item, index: i }) => (
              <ZoomableImage
                uri={item.uri}
                width={width}
                height={height}
                onZoom={setZoomed}
                label={t('viewer.photo', { index: i + 1, count: images.length })}
                testID={`${testID}-image-${i}`}
              />
            )}
          />
          <SafeAreaView style={styles.header} pointerEvents="box-none">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('viewer.close')}
              onPress={onClose}
              hitSlop={12}
              style={styles.close}
              testID={`${testID}-close`}
            >
              <Ionicons name="close" size={28} color="#ffffff" />
            </Pressable>
            {images.length > 1 ? (
              <Text style={[TYPE.label, styles.counter]} testID={`${testID}-counter`}>
                {t('viewer.counter', { index: current + 1, count: images.length })}
              </Text>
            ) : null}
          </SafeAreaView>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

function ZoomableImage({
  uri,
  width,
  height,
  onZoom,
  label,
  testID,
}: {
  readonly uri: string;
  readonly width: number;
  readonly height: number;
  readonly onZoom: (zoomed: boolean) => void;
  readonly label: string;
  readonly testID: string;
}) {
  const [zoomed, setZoomed] = useState(false);
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const savedX = useSharedValue(0);
  const savedY = useSharedValue(0);

  const report = useCallback(
    (value: boolean) => {
      setZoomed(value);
      onZoom(value);
    },
    [onZoom],
  );

  const pinch = usePinchGesture({
    onUpdate: (event) => {
      'worklet';
      scale.value = Math.min(MAX_ZOOM, Math.max(1, savedScale.value * event.scale));
    },
    onDeactivate: () => {
      'worklet';
      if (scale.value <= 1.05) {
        scale.value = withTiming(1);
        x.value = withTiming(0);
        y.value = withTiming(0);
        savedX.value = 0;
        savedY.value = 0;
        savedScale.value = 1;
        scheduleOnRN(report, false);
        return;
      }
      savedScale.value = scale.value;
      scheduleOnRN(report, true);
    },
  });

  // Yakınken sürükleme; görüntünün dışına taşmayacak kadar.
  const pan = usePanGesture({
    enabled: zoomed,
    onUpdate: (event) => {
      'worklet';
      const maxX = ((scale.value - 1) * width) / 2;
      const maxY = ((scale.value - 1) * height) / 2;
      x.value = Math.min(maxX, Math.max(-maxX, savedX.value + event.translationX));
      y.value = Math.min(maxY, Math.max(-maxY, savedY.value + event.translationY));
    },
    onDeactivate: () => {
      'worklet';
      savedX.value = x.value;
      savedY.value = y.value;
    },
  });

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: () => {
      'worklet';
      const next = scale.value > 1 ? 1 : DOUBLE_TAP_ZOOM;
      scale.value = withTiming(next);
      savedScale.value = next;
      x.value = withTiming(0);
      y.value = withTiming(0);
      savedX.value = 0;
      savedY.value = 0;
      scheduleOnRN(report, next > 1);
    },
  });

  const gesture = useSimultaneousGestures(pinch, pan, doubleTap);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[{ width, height }, style]} testID={testID}>
        <Image
          source={{ uri }}
          style={styles.image}
          contentFit="contain"
          accessibilityLabel={label}
          accessibilityIgnoresInvertColors
        />
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  header: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: SPACE.md,
  },
  close: { padding: SPACE.xs },
  counter: { color: '#ffffff', paddingHorizontal: SPACE.md },
  image: { flex: 1 },
});
