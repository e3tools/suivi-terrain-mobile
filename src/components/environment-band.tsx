import Constants from 'expo-constants';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/i18n';
import { API_URL } from '@/lib/config';

/** `demo` for builds from the EAS demo profiles (APP_VARIANT=demo, see app.config.js). */
export const IS_DEMO = Constants.expoConfig?.extra?.variant === 'demo';

const ORANGE = '#C2410C';

/**
 * Orange strip across the top of every screen of the demo app, sign-in included, so nobody enters
 * real field data into the demo server (or mistakes a demo build for the production app).
 * It takes the status bar area; screens below it get no top inset from their own SafeAreaView.
 */
export function EnvironmentBand() {
  const insets = useSafeAreaInsets();
  if (!IS_DEMO) return null;
  return (
    <View style={[styles.band, { paddingTop: insets.top }]} accessibilityRole="header">
      <Text style={styles.text} numberOfLines={1}>
        {t('environment.demo')}
      </Text>
      <Text style={styles.host} numberOfLines={1}>
        {API_URL.replace(/^https?:\/\//, '')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  band: { backgroundColor: ORANGE, paddingBottom: 4, paddingHorizontal: 12, alignItems: 'center' },
  text: { color: '#FFFFFF', fontSize: 13, fontWeight: '800', letterSpacing: 0.3 },
  host: { color: '#FFEDD5', fontSize: 11 },
});
