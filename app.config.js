// Adds the Google Maps key for Android (react-native-maps needs it; Apple Maps on iOS needs none).
// The key comes from the environment: EAS secret GOOGLE_MAPS_ANDROID_API_KEY in the cloud, and the
// git-ignored .env.local on this Mac. Never commit it. Without a key the map is hidden on Android
// (see src/components/worksite-map.tsx) instead of crashing the app.
//
// APP_VARIANT=demo (EAS profiles `demo`, `demo-preview`, `development`) builds a separate app that
// talks to the demo server: its own name, bundle id / package, DÉMO icon and an orange band on every
// screen (src/components/environment-band.tsx). Production and demo install side by side and never
// replace each other, and TestFlight lists them as two apps.
const DEMO = process.env.APP_VARIANT === 'demo';

module.exports = ({ config }) => {
  const androidMapsKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
  const variant = DEMO ? 'demo' : 'production';
  const demo = DEMO
    ? {
        name: 'DÉMO Field Monitoring',
        scheme: 'fieldmonitoringdemo',
        ios: { ...config.ios, bundleIdentifier: 'org.e3initiative.fieldmonitoring.demo', icon: './assets/images/icon-demo.png' },
        android: {
          ...config.android,
          package: 'org.e3initiative.fieldmonitoring.demo',
          adaptiveIcon: { ...config.android.adaptiveIcon, foregroundImage: './assets/images/android-icon-foreground-demo.png' },
        },
        icon: './assets/images/icon-demo.png',
      }
    : {};
  return {
    ...config,
    ...demo,
    plugins: [...(config.plugins ?? []), ['react-native-maps', androidMapsKey ? { androidGoogleMapsApiKey: androidMapsKey } : {}]],
    extra: { ...config.extra, androidMaps: Boolean(androidMapsKey), variant },
  };
};
