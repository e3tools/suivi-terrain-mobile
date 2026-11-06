import * as Crypto from 'expo-crypto';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Banner, Button, Card, Field, Header, Screen, Stat, Txt } from '@/components/ui';
import { formatDuration, formatTime, t } from '@/i18n';
import { api, ApiError, type NearbyWorksite, type Visit } from '@/lib/api';
import { setCurrentVisit, useCurrentVisit } from '@/lib/current-visit';
import { arrivalParams } from '@/lib/check-in';
import { useForms } from '@/lib/forms/store';
import { visitNeedsForm } from '@/lib/forms/visit';
import { getFix, type Fix } from '@/lib/location';
import { isVisit, submit } from '@/lib/queue';
import { clockEvidence } from '@/lib/trusted-clock';
import { colors, space } from '@/theme/tokens';

export default function DepartureScreen() {
  const visit = useCurrentVisit();
  const idempotencyKey = useMemo(() => Crypto.randomUUID(), []);
  const [fix, setFix] = useState<Fix | null | undefined>(undefined);
  const [next, setNext] = useState<NearbyWorksite | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [leaving] = useState(() => new Date());
  const forms = useForms((state) => state);
  // Sub-project sites: at least one form per visit (Brice, 8 Oct). Check-out stays possible: the
  // agent who cannot fill it says why and the visit goes to review.
  const [cannotFill, setCannotFill] = useState(false);
  const [formNote, setFormNote] = useState('');

  useEffect(() => {
    (async () => {
      const result = await getFix();
      const position = 'fix' in result ? result.fix : null;
      setFix(position);
      // The cheapest way to raise per-trip coverage without nagging (UX flows, screen 4).
      if (position && visit) {
        const nearby = await api.nearby(position.lat, position.lng, 5000, visit.worksite.id.startsWith('record:') ? undefined : visit.worksite.id).catch(() => []);
        setNext(nearby.find((w) => w.distance_m != null) ?? null);
      }
    })();
  }, [visit]);

  if (!visit) return null;
  const arrived = visit.serverArrivedAt ?? visit.arrivedAt;
  const onSiteSeconds = Math.floor((leaving.getTime() - new Date(arrived).getTime()) / 1000);
  const unverified = visit.state === 'unverified';
  const needsForm = forms.ready && visitNeedsForm(visit, forms);
  const blocked = needsForm && (!cannotFill || !formNote.trim());

  async function confirm(then?: NearbyWorksite) {
    setSubmitting(true);
    // Check-out is mandatory and never skippable (DEC-1). Time is set by the server, from the
    // trusted clock if this goes out later.
    const clock = await clockEvidence();
    const outcome = await submit<Visit | ApiError>({
      kind: 'check_out',
      localId: visit!.localId,
      body: {
        lat: fix?.lat ?? null,
        lng: fix?.lng ?? null,
        accuracy_m: fix?.accuracy_m ?? null,
        idempotency_key: idempotencyKey,
        clock,
        form_missing_note: needsForm ? formNote.trim() : undefined,
      },
    });
    const result = !outcome.queued && isVisit(outcome.result) ? outcome.result : null;
    await setCurrentVisit(null);
    setSubmitting(false);
    if (result?.state === 'unverified' && !result.field_reason_code) {
      router.replace({ pathname: '/exception', params: { visitId: result.id } });
    } else if (then) {
      router.replace({
        pathname: '/arrival',
        params: arrivalParams(then),
      });
    } else {
      router.dismissTo('/');
    }
  }

  return (
    <Screen
      header={<Header title={t('departure.title', { worksite: visit.worksite.name })} subtitle={t('departure.subtitle')} />}
      footer={
        <Button
          title={t('departure.confirm')}
          onPress={() => confirm()}
          loading={submitting}
          disabled={fix === undefined || blocked}
        />
      }>
      {needsForm ? (
        <Card>
          <Banner toneName="warn" icon="form" body={t('visitForm.missing')} />
          {!cannotFill ? (
            <>
              <Button title={t('visitForm.fillNow')} icon="form" onPress={() => router.back()} />
              <Button title={t('visitForm.cannotFill')} variant="link" onPress={() => setCannotFill(true)} />
            </>
          ) : (
            <Field
              label={t('visitForm.whyNot')}
              hint={t('visitForm.whyNotHint')}
              multiline
              value={formNote}
              onChangeText={setFormNote}
            />
          )}
        </Card>
      ) : null}
      <Card>
        <Txt variant="label">{t('departure.summary')}</Txt>
        <View style={styles.times}>
          <View style={{ flex: 1 }}>
            <Txt variant="small">{t('departure.arrived')}</Txt>
            <Txt style={styles.time}>{formatTime(arrived)}</Txt>
          </View>
          <Icon name="chevronRight" color={colors.ink2} />
          <View style={{ flex: 1, alignItems: 'flex-end' }}>
            <Txt variant="small">{t('departure.leaving')}</Txt>
            <Txt style={styles.time}>{formatTime(leaving)}</Txt>
          </View>
        </View>
        <View style={styles.stats}>
          <Stat label={t('departure.timeOnSite')} value={formatDuration(onSiteSeconds)} />
          <Stat label={t('departure.status')} value={visit.status ? t('departure.submitted') : '—'} />
        </View>
      </Card>

      <Card style={styles.locationRow}>
        <Icon name="pin" size={22} color={colors.primary} />
        <View style={{ flex: 1 }}>
          <Txt>
            {fix === undefined
              ? t('departure.locationPending')
              : fix === null
                ? t('departure.locationUnavailable')
                : t('departure.locationCaptured')}
          </Txt>
          <Txt variant="small">{t('departure.noSecondPhoto')}</Txt>
        </View>
        {fix ? <Icon name="check" size={22} color={colors.good} /> : null}
      </Card>

      <Banner
        toneName={unverified || needsForm ? 'warn' : 'primary'}
        icon={unverified || needsForm ? 'warning' : 'info'}
        body={
          unverified
            ? t('departure.staysUnverified')
            : needsForm
              ? t('visitForm.goesToReview')
              : t('departure.becomesVerified')
        }
      />

      {next ? (
        <View style={styles.next}>
          <Txt style={{ flex: 1 }}>
            {t('departure.nextNearest', {
              name: next.name,
              distance: t('common.metres', { count: next.distance_m ?? 0 }),
            })}
          </Txt>
          {/* Checks out of this visit first: check-out is never skipped. */}
          <Button
            title={t('departure.checkInNext')}
            variant="link"
            onPress={() => confirm(next)}
            disabled={submitting || fix === undefined || blocked}
          />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  times: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  time: { fontSize: 26, lineHeight: 34, fontWeight: '700' },
  stats: { flexDirection: 'row', gap: space.sm },
  locationRow: { flexDirection: 'row', alignItems: 'center' },
  next: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#C9C2B6',
    borderRadius: 16,
    padding: space.lg,
  },
});
