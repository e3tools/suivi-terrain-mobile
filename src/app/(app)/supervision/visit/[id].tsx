import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform, StyleSheet, View } from 'react-native';

import { VisitPhoto } from '@/components/visit-photo';
import { VisitStatePill } from '@/components/visit-state-pill';
import { Banner, Button, Card, Field, Header, Pill, Screen, SectionLabel, Txt } from '@/components/ui';
import { formatDuration, t } from '@/i18n';
import {
  decisionError,
  failureText,
  formatDateTime,
  formatMetres,
  isMock,
  reasonText,
  supervision,
  type Resolution,
  type SupervisedVisit,
} from '@/lib/supervision';
import { colors, space } from '@/theme/tokens';

const EVENTS = new Set([
  'check_in_passed',
  'check_in_failed',
  'check_out',
  'photo_attached',
  'auto_close',
  'resolve_verified',
  'resolve_missed',
  'cancel',
]);
const FLAGS = new Set(['mock_location', 'impossible_travel', 'photo_reuse', 'rotation_repeat']);

function openMap(lat: number, lng: number, label: string) {
  const name = encodeURIComponent(label);
  const url =
    Platform.OS === 'ios'
      ? `http://maps.apple.com/?ll=${lat},${lng}&q=${name}`
      : `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  Linking.openURL(url).catch(() => undefined);
}

/** One visit of a team member, with the evidence and, while it waits for review, the decision (BR-10). */
export default function SupervisedVisitScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [visit, setVisit] = useState<SupervisedVisit | null>(null);
  const [failed, setFailed] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<Resolution | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    supervision
      .visit(id)
      .then((v) => live && setVisit(v))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [id]);

  if (!visit) {
    return (
      <Screen header={<Header title={t('supervision.visit.title')} />}>
        {failed ? <Banner toneName="warn" icon="alert" body={t('supervision.onlineOnly')} /> : <ActivityIndicator />}
      </Screen>
    );
  }

  const v = visit;
  const mock = isMock(v);

  const resolve = async (resolution: Resolution) => {
    if (mock && !note.trim()) {
      setError(t('supervision.review.errorNoteRequired'));
      return;
    }
    setBusy(resolution);
    setError('');
    try {
      await supervision.resolve(v.id, resolution, note.trim());
      router.back();
    } catch (err) {
      setError(decisionError(err));
    } finally {
      setBusy(null);
    }
  };
  const askMissed = () =>
    Alert.alert(
      t('supervision.review.missedConfirmTitle'),
      t('supervision.review.missedConfirmBody', { name: v.user.full_name, site: v.worksite.name }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('supervision.review.missed'), style: 'destructive', onPress: () => void resolve('missed') },
      ],
    );

  return (
    <Screen
      header={<Header title={v.worksite.name} subtitle={`${v.user.full_name} · ${t(`roles.${v.user.role}`)}`} />}
      footer={
        v.awaiting_review ? (
          <View style={{ gap: space.sm }}>
            {error ? <Txt style={{ color: colors.bad, fontWeight: '600' }}>{error}</Txt> : null}
            <View style={styles.actions}>
              <View style={{ flex: 1 }}>
                <Button
                  title={t('supervision.review.accept')}
                  loading={busy === 'verified'}
                  disabled={busy !== null}
                  onPress={() => void resolve('verified')}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  title={t('supervision.review.missed')}
                  variant="secondary"
                  loading={busy === 'missed'}
                  disabled={busy !== null}
                  onPress={askMissed}
                />
              </View>
            </View>
          </View>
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
          <Txt variant="label">{t('supervision.visit.state')}</Txt>
          <VisitStatePill state={v.state} />
        </View>
        {v.unverified_reason ? (
          <Row label={t('supervision.visit.failure')} value={failureText(v)} tone={mock ? colors.bad : colors.warn} />
        ) : null}
        <Row label={t('supervision.visit.fieldReason')} value={reasonText(v)} />
        {mock ? (
          <Banner
            toneName="bad"
            icon="warning"
            body={t('supervision.device.label', { weight: t(`supervision.device.${v.user.device_class}`) })}
          />
        ) : null}
      </Card>

      <Card>
        <Row label={t('supervision.visit.checkin')} value={formatDateTime(v.checked_in_at)} />
        <Row
          label={t('supervision.visit.checkout')}
          value={
            (v.checked_out_at ? formatDateTime(v.checked_out_at) : t('supervision.visit.noCheckout')) +
            (v.auto_closed ? ` · ${t('supervision.visit.autoClosed')}` : '')
          }
        />
        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <Row
              label={t('supervision.visit.timeOnSite')}
              value={v.time_on_site_s != null ? formatDuration(v.time_on_site_s) : '—'}
            />
          </View>
          {v.short_visit ? <Pill toneName="warn" icon="alert" label={t('supervision.visit.shortVisit')} /> : null}
        </View>
      </Card>

      <Card>
        <Row
          label={t('supervision.visit.position')}
          value={
            v.checkin.lat != null && v.checkin.lng != null
              ? `${v.checkin.lat.toFixed(5)}, ${v.checkin.lng.toFixed(5)}`
              : t('supervision.visit.noPosition')
          }
        />
        <Row label={t('supervision.visit.accuracy')} value={formatMetres(v.checkin.accuracy_m)} />
        <Row label={t('supervision.visit.distance')} value={formatMetres(v.checkin.distance_m)} />
        {v.checkin.lat != null && v.checkin.lng != null ? (
          <Button
            title={t('supervision.visit.openMap')}
            variant="secondary"
            icon="map"
            onPress={() => openMap(v.checkin.lat as number, v.checkin.lng as number, v.worksite.name)}
          />
        ) : null}
      </Card>

      {v.forms || v.status ? (
        <Card>
          {v.forms ? (
            <Row
              label={t('supervision.visit.forms')}
              value={
                v.forms.length === 0
                  ? t('supervision.visit.noForms')
                  : v.forms.map((f) => (f.kind === 'record' && f.label ? `${f.name} : ${f.label}` : f.name)).join(' · ')
              }
            />
          ) : null}
          {v.status ? (
            <Row
              label={t('supervision.visit.status')}
              value={[
                t(`onSite.progressOptions.${v.status.works_progress}`),
                t('supervision.visit.issue', {
                  value: v.status.issue_reported ? t('supervision.visit.yes') : t('supervision.visit.no'),
                }),
                v.status.issue_description ? `« ${v.status.issue_description} »` : null,
                v.status.note ? `« ${v.status.note} »` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            />
          ) : null}
        </Card>
      ) : null}

      <View style={styles.section}>
        <SectionLabel>{t('supervision.visit.flags')}</SectionLabel>
        {v.flags.length === 0 ? (
          <Txt variant="small">{t('supervision.visit.noFlags')}</Txt>
        ) : (
          <View style={styles.pills}>
            {v.flags.map((f, i) => (
              <Pill
                key={i}
                toneName={f.kind === 'mock_location' ? 'bad' : 'warn'}
                icon="warning"
                label={t(`supervision.visit.flag.${FLAGS.has(f.kind) ? f.kind : 'other'}`)}
              />
            ))}
          </View>
        )}
      </View>

      {v.events && v.events.length > 0 ? (
        <View style={styles.section}>
          <SectionLabel>{t('supervision.visit.timeline')}</SectionLabel>
          <Card>
            {v.events.map((e, i) => (
              <View key={i} style={styles.event}>
                <Txt variant="small">{formatDateTime(e.at)}</Txt>
                <Txt>
                  {t(`supervision.visit.event.${EVENTS.has(e.event) ? e.event : 'unknown'}`)}
                  {e.actor ? ` ${t('supervision.visit.eventBy', { actor: e.actor })}` : ''}
                </Txt>
                {e.note ? <Txt variant="small">« {e.note} »</Txt> : null}
              </View>
            ))}
          </Card>
        </View>
      ) : null}

      {v.state === 'cancelled' && v.cancelled_at ? (
        <Txt variant="small">
          {t('supervision.visit.cancelledBy', { date: formatDateTime(v.cancelled_at) })}
          {v.cancel_note ? ` — « ${v.cancel_note} »` : ''}
        </Txt>
      ) : null}

      {v.awaiting_review ? (
        <View style={styles.section}>
          <SectionLabel>{t('supervision.visit.decision')}</SectionLabel>
          <Field
            label={t(mock ? 'supervision.visit.note' : 'supervision.visit.noteOptional')}
            value={note}
            onChangeText={setNote}
            placeholder={t('supervision.visit.noteHint')}
            multiline
          />
        </View>
      ) : v.resolved_by && v.resolved_at ? (
        <Txt variant="small">
          {t('supervision.visit.resolvedBy', { name: v.resolved_by, date: formatDateTime(v.resolved_at) })}
          {v.resolution_note ? ` — « ${v.resolution_note} »` : ''}
        </Txt>
      ) : null}
    </Screen>
  );
}

function Row({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Txt variant="small">{label}</Txt>
      <Txt style={tone ? { color: tone, fontWeight: '600' } : undefined}>{value}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%', height: 220 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  actions: { flexDirection: 'row', gap: space.sm },
  section: { gap: space.md },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  event: { gap: 2 },
});
