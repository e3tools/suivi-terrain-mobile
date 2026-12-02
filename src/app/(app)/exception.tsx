import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';

import { PhotoCard } from '@/components/photo-card';
import { Banner, Button, Card, CheckRow, Choice, Field, Header, Screen, Txt } from '@/components/ui';
import { formatDate, formatTime, t } from '@/i18n';
import { api, programmeConfig, type ReasonCode, type Visit } from '@/lib/api';
import { CheckInRejected, openCamera, performCheckIn } from '@/lib/check-in';
import { useCapturedPhoto, useCapturedSelfie } from '@/lib/current-visit';
import { linkVisit, submit } from '@/lib/queue';
import { space } from '@/theme/tokens';

const REASONS: ReasonCode[] = ['battery_died', 'no_network', 'forgot', 'app_closed', 'no_location_fix', 'other'];

function RecordedChecks({ visit }: { visit: Visit }) {
  const r = visit.unverified_reason;
  const { distance_m, accuracy_m, lat } = visit.checkin;
  let location: { ok: boolean; text: string; bad?: boolean };
  if (r === 'mock_location') location = { ok: false, text: t('exception.mock'), bad: true };
  else if (r === 'no_coordinate') location = { ok: false, text: t('exception.noCoordinate') };
  else if (lat === null) location = { ok: false, text: t('exception.locationNone') };
  else if (r === 'location_failed') location = { ok: false, text: t('exception.locationFailed') };
  else
    location = {
      ok: true,
      text: t('exception.locationOk', {
        distance: t('common.metres', { count: distance_m ?? 0 }),
        accuracy: t('common.metres', { count: accuracy_m ?? 0 }),
      }),
    };
  return (
    <Card>
      <Txt variant="label">{t('exception.recorded')}</Txt>
      <CheckRow
        ok={visit.has_photo}
        text={visit.has_photo ? t('exception.photoOk', { time: formatTime(visit.checked_in_at) }) : t('exception.photoMissing')}
      />
      <CheckRow ok={location.ok} text={location.text} warnTone={location.bad ? 'bad' : 'warn'} />
      <CheckRow
        ok={!!visit.checked_out_at}
        text={
          visit.checked_out_at
            ? t('exception.checkoutOk', { time: formatTime(visit.checked_out_at) })
            : t('exception.checkoutMissing')
        }
      />
    </Card>
  );
}

export default function ExceptionScreen() {
  const params = useLocalSearchParams<{
    visitId?: string;
    mode?: 'pre';
    localId?: string;
    worksiteId?: string;
    name?: string;
    village?: string;
    hasCoordinate?: string;
    highRisk?: string;
  }>();
  const pre = params.mode === 'pre';
  const photo = useCapturedPhoto();
  const selfie = useCapturedSelfie();
  const [visit, setVisit] = useState<Visit | null>(null);
  const [slaHours, setSlaHours] = useState(72);
  const [reason, setReason] = useState<ReasonCode | null>(pre ? 'no_location_fix' : null);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    programmeConfig()
      .then((c) => setSlaHours(c.review_sla_hours))
      .catch(() => undefined);
    if (params.visitId) {
      api
        .visit(params.visitId)
        .then((v) => {
          setVisit(v);
          if (v.unverified_reason === 'location_failed') setReason((r) => r ?? 'no_location_fix');
        })
        .catch(() => setError(t('common.networkError')));
    }
  }, [params.visitId]);

  async function send() {
    if (!reason) return;
    setSubmitting(true);
    setError(null);
    try {
      const trimmed = note.trim() || undefined;
      if (pre) {
        const localId = params.localId!;
        await performCheckIn({
          localId,
          worksite: {
            id: params.worksiteId!,
            name: params.name!,
            village: params.village!,
            has_coordinate: params.hasCoordinate === '1',
            is_high_risk: params.highRisk === '1',
          },
          fix: null,
          photoUri: photo!,
          selfieUri: selfie!,
        });
        await submit({ kind: 'reason', localId, code: reason, note: trimmed });
        // The visit continues: status and check-out are still required.
        router.replace('/on-site');
      } else {
        const id = params.visitId!;
        await linkVisit(id, id);
        await submit({ kind: 'reason', localId: id, code: reason, note: trimmed });
        router.dismissTo('/');
      }
    } catch (e) {
      setError(e instanceof CheckInRejected ? t('common.unknownError') : t('common.networkError'));
    } finally {
      setSubmitting(false);
    }
  }

  const subtitle = pre
    ? `${params.name} · ${params.village}`
    : visit
      ? `${visit.worksite.name} · ${visit.worksite.village.name} · ${formatDate(visit.checked_in_at)}`
      : undefined;

  return (
    <Screen
      header={<Header title={pre ? t('exception.preCheckInTitle') : t('exception.title')} subtitle={subtitle} />}
      footer={
        <Button
          title={pre ? t('exception.recordAndSend') : t('exception.send')}
          onPress={send}
          loading={submitting}
          disabled={!reason || (pre && (!photo || !selfie)) || (!pre && !visit)}
        />
      }>
      {/* This sentence is the whole point of the screen. Do not soften or bury it. */}
      <Banner
        toneName="warn"
        icon="warning"
        title={t('exception.notMissed')}
        body={pre ? t('exception.preCheckInBody') : t('exception.body', { hours: slaHours })}
      />
      {error ? <Banner toneName="bad" icon="alert" body={error} /> : null}
      {!pre && !visit && !error ? <ActivityIndicator style={{ marginTop: space.lg }} /> : null}
      {visit ? <RecordedChecks visit={visit} /> : null}
      {pre ? (
        <>
          <Card>
            <Txt variant="label">{t('exception.recorded')}</Txt>
            <CheckRow ok={!!photo} text={photo ? t('exception.photoOk', { time: formatTime(new Date()) }) : t('exception.photoMissing')} />
            <CheckRow ok={false} text={t('exception.locationNone')} />
          </Card>
          <PhotoCard selfie uri={selfie} onOpenCamera={() => openCamera(params.localId!, 'selfie')} />
          <PhotoCard uri={photo} onOpenCamera={() => openCamera(params.localId!)} />
        </>
      ) : null}
      <Txt style={{ fontWeight: '700' }}>{t('exception.reason')}</Txt>
      <Choice
        options={REASONS.map((value) => ({ value, label: t(`exception.reasons.${value}`) }))}
        value={reason}
        onChange={setReason}
      />
      <Field label={t('exception.noteForSc')} hint={t('common.optional')} multiline value={note} onChangeText={setNote} />
    </Screen>
  );
}
