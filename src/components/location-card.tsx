import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Card, Pill, Stat, Txt } from '@/components/ui';
import { formatTime, t } from '@/i18n';
import type { Fix } from '@/lib/location';
import { colors, space } from '@/theme/tokens';

export type LocationPreview = {
  fix: Fix | null;
  error: 'denied' | 'unavailable' | null;
  distance_m: number | null;
  tolerance_m: number;
  max_accuracy_m: number;
  hasCoordinate: boolean;
  serverTime: string | null;
  loading: boolean;
};

/** A preview for the user. The server repeats the check and its result is what counts. */
export function previewStatus(p: LocationPreview) {
  if (!p.hasCoordinate) return { toneName: 'warn' as const, icon: 'info' as const, label: t('arrival.noCoordinate') };
  if (p.fix?.accuracy_m != null && p.fix.accuracy_m > p.max_accuracy_m)
    return { toneName: 'warn' as const, icon: 'alert' as const, label: t('arrival.poorAccuracy') };
  if (p.distance_m == null || p.distance_m > p.tolerance_m)
    return { toneName: 'warn' as const, icon: 'alert' as const, label: t('arrival.tooFar') };
  return { toneName: 'good' as const, icon: 'check' as const, label: t('arrival.atWorksite') };
}

export function LocationCard({ preview, onRefresh }: { preview: LocationPreview; onRefresh: () => void }) {
  const { fix, loading } = preview;
  const status = fix ? previewStatus(preview) : null;
  const distance =
    preview.distance_m != null ? t('common.metres', { count: preview.distance_m }) : preview.hasCoordinate && fix ? '> 20 km' : '—';
  return (
    <Card>
      <View style={styles.row}>
        <Icon name="pin" size={22} color={colors.primary} />
        <Txt style={styles.title}>{t('arrival.location')}</Txt>
        {loading ? <Pill toneName="neutral" icon="clock" label={t('arrival.locating')} /> : null}
        {!loading && status ? <Pill {...status} /> : null}
      </View>
      <View style={styles.stats}>
        <Stat label={t('arrival.distance')} value={loading ? '…' : distance} />
        <Stat
          label={t('arrival.accuracy')}
          value={fix?.accuracy_m != null ? `±${Math.round(fix.accuracy_m)} m` : '—'}
        />
        <Stat label={t('arrival.time')} value={preview.serverTime ? formatTime(preview.serverTime) : '—'} />
      </View>
      {preview.error === 'denied' ? <Txt style={{ color: colors.warn }}>{t('arrival.permissionDenied')}</Txt> : null}
      {preview.error === 'unavailable' ? <Txt style={{ color: colors.warn }}>{t('nearby.noFix')}</Txt> : null}
      <Txt variant="small">
        {preview.hasCoordinate ? t('arrival.locationCaption') : t('arrival.noCoordinateCaption')}
      </Txt>
      {!loading && (preview.error || status?.toneName === 'warn') ? (
        <Button title={t('arrival.refreshLocation')} variant="secondary" icon="refresh" onPress={onRefresh} />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  title: { fontWeight: '700', flex: 1 },
  stats: { flexDirection: 'row', gap: space.sm },
});
