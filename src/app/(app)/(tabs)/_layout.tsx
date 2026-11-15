import { Tabs } from 'expo-router/js-tabs';
import type { ColorValue } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { t } from '@/i18n';
import { attentionItems, unsentCount, useForms } from '@/lib/forms/store';
import { canSupervise } from '@/lib/supervision';
import { useAuth } from '@/providers/auth-provider';
import { colors } from '@/theme/tokens';

function tabIcon(name: IconName) {
  return function TabIcon({ color }: { color: ColorValue }) {
    return <Icon name={name} size={24} color={String(color)} />;
  };
}

/**
 * The app's sections, always one tap away: visits (the home screen), MIS forms and the visit
 * history. Forms is a section of its own, as important as worksites, not a banner on the home screen.
 * An SC gets a fourth one, Supervision: the dashboard's pages, native
 * (Brice, 11 Nov: most SCs work on a phone and should need one app only).
 */
export default function TabsLayout() {
  // Badge on Forms: what needs the agent's attention, else what waits to be sent.
  const badge = useForms((s) => {
    if (!s.ready) return 0;
    return attentionItems(s).length || unsentCount(s);
  });
  const attention = useForms((s) => s.ready && attentionItems(s).length > 0);
  const { user } = useAuth();
  const supervisor = canSupervise(user?.role);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.ink2,
        tabBarLabelStyle: { fontSize: 13, fontWeight: '700' },
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border, minHeight: 60 },
      }}>
      <Tabs.Screen name="index" options={{ title: t('tabs.visits'), tabBarIcon: tabIcon('pin') }} />
      <Tabs.Screen
        name="supervision"
        options={{
          title: t('tabs.supervision'),
          tabBarIcon: tabIcon('team'),
          // Hidden, not just disabled, for field agents.
          href: supervisor ? undefined : null,
        }}
      />
      <Tabs.Screen
        name="forms"
        options={{
          title: t('tabs.forms'),
          tabBarIcon: tabIcon('form'),
          tabBarBadge: badge || undefined,
          tabBarBadgeStyle: { backgroundColor: attention ? colors.bad : colors.primary, color: colors.surface },
        }}
      />
      <Tabs.Screen name="history" options={{ title: t('tabs.history'), tabBarIcon: tabIcon('clock') }} />
    </Tabs>
  );
}
