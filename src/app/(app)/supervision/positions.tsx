import { Redirect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, Platform, StyleSheet, View } from 'react-native';

import { useFocusRefresh } from '@/components/home/use-home-data';
import { VisitPhoto } from '@/components/visit-photo';
import { Banner, Button, Card, Header, Pill, Screen, Txt } from '@/components/ui';
import { t } from '@/i18n';
import {
  canConfirmPositions,
  decisionError,
  formatDateTime,
  formatMetres,
  supervision,
  type CoordinateCapture,
  type PendingCoordinates,
} from '@/lib/supervision';
import { useAuth } from '@/providers/auth-provider';
import { colors, space } from '@/theme/tokens';

function openMap(lat: number, lng: number, label: string) {
  const name = encodeURIComponent(label);
  const url =
    Platform.OS === 'ios'
      ? `http://maps.apple.com/?ll=${lat},${lng}&q=${name}`
      : `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  Linking.openURL(url).catch(() => undefined);
}

/**
 * Positions captured in the field that wait for confirmation (BR-9). Until one is confirmed the
 * worksite has no geofence, so its check-ins stay unverified.
 */
export default function PositionsScreen() {
  const { user } = useAuth();
  const [data, setData] = useState<PendingCoordinates | null>(null);
  // Decided here: a confirmed site (its id) or a rejected capture (its id). They stay off the
  // list whatever a reload answers.
  const [decided, setDecided] = useState<string[]>([]);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setData(await supervision.pendingPositions());
  }, []);
  const { loading, error, reload } = useFocusRefresh(load);

  if (!canConfirmPositions(user?.role)) return <Redirect href="/" />;

  const groups = (data?.results ?? [])
    .filter((g) => !decided.includes(g.worksite.id))
    .map((g) => ({ ...g, captures: g.captures.filter((c) => !decided.includes(c.id)) }))
    .filter((g) => g.captures.length > 0);
  const without = data?.without_capture ?? [];

  return (
    <Screen header={<Header title={t('supervision.positions.title')} subtitle={t('supervision.positions.subtitle')} />}>
      {error ? <Banner toneName="warn" icon="alert" body={t('supervision.onlineOnly')} onPress={reload} /> : null}
      {loading && !data ? <ActivityIndicator /> : null}
      {notice ? <Banner toneName="good" icon="check" body={notice} /> : null}
      {data && groups.length === 0 ? <Txt variant="small">{t('supervision.positions.empty')}</Txt> : null}

      {groups.map((g) => {
        const high = g.captures.length > 1 && g.spread_m > g.worksite.tolerance_m;
        return (
          <View key={g.worksite.id} style={styles.group}>
            <View style={{ gap: 2 }}>
              <Txt variant="heading">{g.worksite.name}</Txt>
              <Txt variant="small">
                {g.worksite.village.name} ·{' '}
                {t('supervision.positions.tolerance', { tolerance: formatMetres(g.worksite.tolerance_m) })}
              </Txt>
            </View>
            {g.captures.length > 1 ? (
              <Pill
                toneName={high ? 'warn' : 'neutral'}
                icon={high ? 'warning' : 'info'}
                label={
                  high
                    ? t('supervision.positions.spreadHigh', {
                        spread: formatMetres(g.spread_m),
                        tolerance: formatMetres(g.worksite.tolerance_m),
                      })
                    : t('supervision.positions.spread', { spread: formatMetres(g.spread_m) })
                }
              />
            ) : null}
            {g.captures.map((c) => (
              <CaptureCard
                key={c.id}
                capture={c}
                siteName={g.worksite.name}
                onDone={(confirmed) => {
                  setDecided((ids) => [...ids, confirmed ? g.worksite.id : c.id]);
                  setNotice(
                    confirmed
                      ? t('supervision.positions.confirmed', { name: g.worksite.name })
                      : t('supervision.positions.rejected'),
                  );
                  reload();
                }}
              />
            ))}
          </View>
        );
      })}

      {without.length > 0 ? (
        <Card>
          <Txt style={{ fontWeight: '700' }}>{t('supervision.positions.withoutCapture', { count: without.length })}</Txt>
          <Txt variant="small">{t('supervision.positions.withoutCaptureHint')}</Txt>
          {without.map((w) => (
            <Txt key={w.id}>
              {w.name} · {w.village}
            </Txt>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}

function CaptureCard({
  capture: c,
  siteName,
  onDone,
}: {
  capture: CoordinateCapture;
  siteName: string;
  onDone: (confirmed: boolean) => void;
}) {
  const [busy, setBusy] = useState<'confirm' | 'reject' | null>(null);
  const [error, setError] = useState('');

  const decide = async (decision: 'confirm' | 'reject') => {
    setBusy(decision);
    setError('');
    try {
      await supervision.decidePosition(c.id, decision);
      onDone(decision === 'confirm');
    } catch (err) {
      setError(decisionError(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      {c.has_photo && c.visit_id ? (
        <VisitPhoto visitId={c.visit_id} hasPhoto style={styles.photo} />
      ) : (
        <Txt variant="small">{t('supervision.positions.fromForm')}</Txt>
      )}
      <Txt style={{ fontWeight: '600' }}>
        {t('supervision.positions.capture', { name: c.captured_by, date: formatDateTime(c.captured_at) })}
      </Txt>
      <Txt>
        {t('supervision.positions.value', {
          lat: c.latitude.toFixed(6),
          lng: c.longitude.toFixed(6),
          accuracy: formatMetres(c.accuracy_m),
        })}
      </Txt>
      <Button
        title={t('supervision.visit.openMap')}
        variant="link"
        icon="map"
        onPress={() => openMap(c.latitude, c.longitude, siteName)}
      />
      {error ? <Txt style={{ color: colors.bad, fontWeight: '600' }}>{error}</Txt> : null}
      <View style={styles.actions}>
        <View style={{ flex: 1.4 }}>
          <Button
            title={t('supervision.positions.confirm')}
            loading={busy === 'confirm'}
            disabled={busy !== null}
            onPress={() => void decide('confirm')}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            title={t('supervision.positions.reject')}
            variant="secondary"
            loading={busy === 'reject'}
            disabled={busy !== null}
            onPress={() => void decide('reject')}
          />
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  group: { gap: space.md },
  photo: { width: '100%', height: 180 },
  actions: { flexDirection: 'row', gap: space.sm },
});
