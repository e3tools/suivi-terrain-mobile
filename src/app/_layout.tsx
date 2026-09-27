import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { flush } from '@/lib/queue';
import { AuthProvider, useAuth } from '@/providers/auth-provider';
import { colors } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync();

const theme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: colors.page, primary: colors.primary, text: colors.ink },
};

const RETRY_INTERVAL_MS = 30_000;

export default function RootLayout() {
  useEffect(() => {
    // Retry queued submissions when the app returns to the foreground and periodically
    // while it is open. Nothing runs in the background.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') flush().catch(() => undefined);
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') flush().catch(() => undefined);
    }, RETRY_INTERVAL_MS);
    return () => {
      subscription.remove();
      clearInterval(timer);
    };
  }, []);

  return (
    <ThemeProvider value={theme}>
      <StatusBar style="dark" />
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
    </ThemeProvider>
  );
}

function RootNavigator() {
  const { status } = useAuth();

  useEffect(() => {
    if (status !== 'loading') SplashScreen.hideAsync();
  }, [status]);

  if (status === 'loading') return null;
  const signedIn = status === 'signedIn';
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
    </Stack>
  );
}
