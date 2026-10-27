import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { KeyboardProvider } from 'react-native-keyboard-controller';

import { EnvironmentBand, IS_DEMO } from '@/components/environment-band';
import { loadLocale, useLocale } from '@/i18n';
import { flush } from '@/lib/queue';
import { refreshClockAnchor } from '@/lib/trusted-clock';
import { AuthProvider, useAuth } from '@/providers/auth-provider';
import { colors } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync();

const theme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: colors.page, primary: colors.primary, text: colors.ink },
};

const RETRY_INTERVAL_MS = 30_000;

export default function RootLayout() {
  const [localeReady, setLocaleReady] = useState(false);
  const locale = useLocale();

  useEffect(() => {
    loadLocale().finally(() => setLocaleReady(true));
  }, []);

  useEffect(() => {
    // Retry queued submissions when the app returns to the foreground and periodically
    // while it is open. Nothing runs in the background.
    // Each time the app is online it also renews the trusted-clock anchor (offline visit times).
    refreshClockAnchor();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        flush().catch(() => undefined);
        refreshClockAnchor();
      }
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') {
        flush().catch(() => undefined);
        refreshClockAnchor();
      }
    }, RETRY_INTERVAL_MS);
    return () => {
      subscription.remove();
      clearInterval(timer);
    };
  }, []);

  if (!localeReady) return null;
  return (
    <KeyboardProvider>
      <ThemeProvider value={theme}>
        <StatusBar style={IS_DEMO ? 'light' : 'dark'} />
        <View style={{ flex: 1 }}>
          <EnvironmentBand key={`band-${locale}`} />
          <AuthProvider>
            {/* Keyed on the language so every screen re-renders its strings when it changes. */}
            <RootNavigator key={locale} />
          </AuthProvider>
        </View>
      </ThemeProvider>
    </KeyboardProvider>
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
