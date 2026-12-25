import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { CartButton } from '../../components/cart/cart-button';
import { NotificationBell } from '../../components/notification-bell';
import { useRealtime } from '../../lib/realtime';
import { usePalette } from '../../theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

const TABS: readonly { name: string; title: string; icon: IconName }[] = [
  { name: 'index', title: 'tabs.discover', icon: 'compass-outline' },
  { name: 'post', title: 'tabs.post', icon: 'add-circle-outline' },
  { name: 'messages', title: 'tabs.messages', icon: 'chatbubbles-outline' },
  { name: 'orders', title: 'tabs.orders', icon: 'receipt-outline' },
  { name: 'account', title: 'tabs.account', icon: 'person-circle-outline' },
];

function HeaderActions() {
  return (
    <View style={{ flexDirection: 'row' }}>
      <CartButton />
      <NotificationBell />
    </View>
  );
}

export default function TabsLayout() {
  const { t } = useTranslation();
  const palette = usePalette();
  const { unread } = useRealtime();
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: palette.card },
        headerTintColor: palette.foreground,
        tabBarStyle: { backgroundColor: palette.card, borderTopColor: palette.border },
        tabBarActiveTintColor: palette.primary,
        tabBarInactiveTintColor: palette.mutedForeground,
        sceneStyle: { backgroundColor: palette.background },
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: t(tab.title),
            tabBarButtonTestID: `tab-${tab.name}`,
            // Okunmamış iletisi olan sohbet sayısı (ADR-0073).
            tabBarBadge: tab.name === 'messages' && unread > 0 ? unread : undefined,
            // Ana sayfada sepet (ADR-0103) ve bildirim zili (ADR-0074).
            ...(tab.name === 'index' ? { headerRight: () => <HeaderActions /> } : {}),
            tabBarIcon: ({ focused, size }) => (
              <Ionicons
                name={tab.icon}
                size={size}
                color={focused ? palette.primary : palette.mutedForeground}
              />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
