import { Stack } from 'expo-router';

import { Button, Centered, Screen, Txt } from '@/components/ui';
import { t } from '@/i18n';
import { useAuth } from '@/providers/auth-provider';

const WEB_ONLY_ROLES = new Set(['rdp', 'admin']);

export default function AppLayout() {
  const { user, signOut } = useAuth();
  if (user && WEB_ONLY_ROLES.has(user.role)) {
    return (
      <Screen scroll={false}>
        <Centered>
          <Txt variant="title">{t('webOnly.title')}</Txt>
          <Txt style={{ textAlign: 'center' }}>{t('webOnly.body')}</Txt>
          <Button title={t('webOnly.signOut')} variant="secondary" onPress={signOut} />
        </Centered>
      </Screen>
    );
  }
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="camera" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
    </Stack>
  );
}
