import Constants from 'expo-constants';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import MapView, { Circle, Marker } from 'react-native-maps';

import { Button, Card, Txt } from '@/components/ui';
import { t } from '@/i18n';
import type { Fix } from '@/lib/location';
import { colors, radius, space } from '@/theme/tokens';

type Point = { latitude: number; longitude: number };

/** Google Maps on Android needs an API key; a build without one would crash when the map mounts. */
const MAP_AVAILABLE = Platform.OS !== 'android' || Boolean(Constants.expoConfig?.extra?.androidMaps);

/** A region that shows both the worksite and the person, with some margin. */
function regionFor(site: Point, me: Point | null, toleranceM: number) {
  const minDelta = (toleranceM * 4) / 111_000;
  if (!me) return { ...site, latitudeDelta: minDelta, longitudeDelta: minDelta };
  const latDelta = Math.max(Math.abs(site.latitude - me.latitude) * 2.6, minDelta);
  const lngDelta = Math.max(Math.abs(site.longitude - me.longitude) * 2.6, minDelta);
  return {
    latitude: (site.latitude + me.latitude) / 2,
    longitude: (site.longitude + me.longitude) / 2,
    latitudeDelta: latDelta,
    longitudeDelta: lngDelta,
  };
}

function openDirections(site: Point, name: string) {
  const { latitude, longitude } = site;
  const label = encodeURIComponent(name);
  const url =
    Platform.OS === 'ios'
      ? `http://maps.apple.com/?daddr=${latitude},${longitude}&q=${label}`
      : `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`;
  Linking.openURL(url).catch(() => undefined);
}

/**
 * Where the worksite is and where you are. The green circle is the check-in zone
 * (the worksite's tolerance). The blue dot is the phone's live position while this
 * screen is open; the check-in itself still uses one fix and the server's distance.
 */
export function WorksiteMap({
  site,
  name,
  toleranceM,
  fix,
}: {
  site: Point;
  name: string;
  toleranceM: number;
  fix: Fix | null;
}) {
  const me = fix ? { latitude: fix.lat, longitude: fix.lng } : null;
  return (
    <Card style={styles.card}>
      {MAP_AVAILABLE ? (
        <View style={styles.mapWrap}>
          <MapView
            key={me ? `${me.latitude.toFixed(4)},${me.longitude.toFixed(4)}` : 'site'}
            style={StyleSheet.absoluteFill}
            initialRegion={regionFor(site, me, toleranceM)}
            showsUserLocation
            showsMyLocationButton
            showsCompass={false}
            toolbarEnabled={false}
            accessibilityLabel={t('map.accessibility', { name })}>
            <Circle
              center={site}
              radius={toleranceM}
              fillColor="rgba(21, 128, 61, 0.15)"
              strokeColor={colors.good}
              strokeWidth={2}
            />
            <Marker coordinate={site} title={name} description={t('map.zone', { radius: toleranceM })} pinColor={colors.primary} />
          </MapView>
        </View>
      ) : null}
      <View style={styles.legend}>
        <Txt variant="small">{t('map.legend', { radius: toleranceM })}</Txt>
        <Button
          title={t('map.directions')}
          variant="secondary"
          icon="pin"
          onPress={() => openDirections(site, name)}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden', gap: 0 },
  mapWrap: { height: 240, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, overflow: 'hidden' },
  legend: { padding: space.lg, gap: space.md },
});
