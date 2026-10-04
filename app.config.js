// Adds the Google Maps key for Android (react-native-maps needs it; Apple Maps on iOS needs none).
// The key comes from the environment: EAS secret GOOGLE_MAPS_ANDROID_API_KEY in the cloud, and the
// git-ignored .env.local on this Mac. Never commit it. Without a key the map is hidden on Android
// (see src/components/worksite-map.tsx) instead of crashing the app.
module.exports = ({ config }) => {
  const androidMapsKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
  return {
    ...config,
    plugins: [...(config.plugins ?? []), ['react-native-maps', androidMapsKey ? { androidGoogleMapsApiKey: androidMapsKey } : {}]],
    extra: { ...config.extra, androidMaps: Boolean(androidMapsKey) },
  };
};
