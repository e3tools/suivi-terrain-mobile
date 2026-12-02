import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { VisitPhoto } from '@/components/visit-photo';
import { VisitStatePill } from '@/components/visit-state-pill';
import { Banner, Button, Card, Header, Screen, Stat, Txt } from '@/components/ui';
import { formatDate, formatDuration, formatTime, t } from '@/i18n';
import { api, type Visit } from '@/lib/api';
import { space } from '@/theme/tokens';

/** One of my visits, in full: photo, times, position, what I reported, and the review outcome. */
export default function VisitDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [visit, setVisit] = useState<Visit | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    api.visit(id).then(setVisit).catch(() => setError(true));
  }, [id]);

  if (!visit) {
    return (
      <Screen header={<Header title={t('history.detailTitle')} />}>
        {error ? <Banner toneName="warn" icon="alert" body={t('common.networkError')} /> : <ActivityIndicator />}
      </Screen>
    );
  }

  const v = visit;
  return (
    <Screen
      header={<Header title={v.worksite.name} subtitle={`${v.worksite.village.name} · ${formatDate(v.checked_in_at)}`} />}
      footer={
        v.needs_reason ? (
          <Button
            title={t('onSite.addReason')}
            onPress={() => router.push({ pathname: '/exception', params: { visitId: v.id } })}
          />
        ) : undefined
      }>
      {v.has_selfie ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <VisitPhoto selfie visitId={v.id} hasPhoto style={[styles.photo, { flex: 1 }]} />
          <VisitPhoto visitId={v.id} hasPhoto={v.has_photo} style={[styles.photo, { flex: 1 }]} />
        </View>
      ) : (
        <VisitPhoto visitId={v.id} hasPhoto={v.has_photo} style={styles.photo} />
      )}
      <Card>
        <View style={styles.rowBetween}>
          <Txt variant="label">{t('history.result')}</Txt>
          <VisitStatePill state={v.state} />
        </View>
        {v.unverified_reason ? (
          <Txt style={{ fontWeight: '600' }}>{t(`reasons.${v.unverified_reason}`)}</Txt>
        ) : null}
        {v.field_reason_code ? (
          <Txt variant="small">
            {t('history.yourReason', { reason: t(`exception.reasons.${v.field_reason_code}`) })}
            {v.field_reason ? ` — “${v.field_reason}”` : ''}
          </Txt>
        ) : null}
        {v.resolved_by && v.resolved_at ? (
          <Txt variant="small">
            {t('history.reviewedBy', { name: v.resolved_by, date: formatDate(v.resolved_at) })}
            {v.resolution_note ? ` — “${v.resolution_note}”` : ''}
          </Txt>
        ) : v.awaiting_review ? (
          <Txt variant="small">{t('history.awaitingReview')}</Txt>
        ) : null}
      </Card>
      <Card>
        <View style={styles.stats}>
          <Stat label={t('departure.arrived')} value={formatTime(v.checked_in_at)} />
          <Stat label={t('departure.leaving')} value={v.checked_out_at ? formatTime(v.checked_out_at) : '—'} />
        </View>
        <View style={styles.stats}>
          <Stat
            label={t('departure.timeOnSite')}
            value={v.time_on_site_s != null ? formatDuration(v.time_on_site_s) : '—'}
          />
          <Stat
            label={t('arrival.distance')}
            value={v.checkin.distance_m != null ? t('common.metres', { count: v.checkin.distance_m }) : '—'}
          />
        </View>
      </Card>
      <Card>
        <Txt variant="label">{t('onSite.status')}</Txt>
        {v.status ? (
          <>
            <Txt>{t(`onSite.progressOptions.${v.status.works_progress}`)}</Txt>
            <Txt variant="small">
              {t('onSite.issue')} {v.status.issue_reported ? t('onSite.yes') : t('onSite.no')}
            </Txt>
            {v.status.note ? <Txt variant="small">“{v.status.note}”</Txt> : null}
          </>
        ) : (
          <Txt variant="small">{t('history.noStatus')}</Txt>
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%', height: 240 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  stats: { flexDirection: 'row', gap: space.sm },
});
