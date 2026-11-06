import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { VisitForms } from '@/components/visit-forms';
import { Banner, Button, Choice, Field, Screen, Txt } from '@/components/ui';
import { formatDuration, formatTime, t } from '@/i18n';
import type { WorksProgress } from '@/lib/api';
import { updateCurrentVisit, useCurrentVisit } from '@/lib/current-visit';
import { useForms } from '@/lib/forms/store';
import { siteRecordType } from '@/lib/forms/visit';
import { serverIdFor, submit } from '@/lib/queue';
import { colors, space } from '@/theme/tokens';

function useElapsed(since: string | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return since ? Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000)) : 0;
}

export default function OnSiteScreen() {
  const visit = useCurrentVisit();
  const elapsed = useElapsed(visit?.serverArrivedAt ?? visit?.arrivedAt);
  const [progress, setProgress] = useState<WorksProgress>(visit?.status?.works_progress ?? 'on_schedule');
  const [issue, setIssue] = useState<'no' | 'yes'>(visit?.status?.issue_reported ? 'yes' : 'no');
  const [issueDescription, setIssueDescription] = useState(visit?.status?.issue_description ?? '');
  const [note, setNote] = useState(visit?.status?.note ?? '');
  const [submitting, setSubmitting] = useState(false);
  const recordType = useForms((s) => (s.ready ? siteRecordType(s) : undefined));

  if (!visit) {
    return (
      <Screen>
        <Button title={t('common.back')} variant="secondary" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const serverId = serverIdFor(visit.localId);
  // Sub-project visits: progress and problems are asked in the visit's form (F2), so the
  // separate status questions are not asked twice (field test, 9 Oct).
  const formVisit = Boolean(visit.checkinKey && recordType);
  // A reported problem needs a description (field test, Cotonou).
  const missingDescription = issue === 'yes' && !issueDescription.trim();
  const unverified = visit.state === 'unverified';

  async function submitStatus() {
    if (formVisit) {
      router.push('/departure');
      return;
    }
    setSubmitting(true);
    const status = {
      works_progress: progress,
      issue_reported: issue === 'yes',
      issue_description: issue === 'yes' ? issueDescription.trim() : undefined,
      note: note.trim() || undefined,
    };
    // Submitted in the same session as the check-in (Story 2.5).
    await submit({ kind: 'status', localId: visit!.localId, body: status });
    await updateCurrentVisit({ status });
    setSubmitting(false);
    router.push('/departure');
  }

  return (
    <Screen
      header={
        <SafeAreaView edges={[]} style={styles.hero}>
          <View style={styles.heroTop}>
            <Icon name="check" size={20} color="#FFFFFF" />
            <Txt style={styles.heroLabel}>{t('onSite.checkedIn')}</Txt>
          </View>
          <View style={styles.heroRow}>
            <View style={{ flex: 1 }}>
              <Txt style={styles.heroTitle} numberOfLines={2}>
                {visit.worksite.name}
              </Txt>
              <Txt style={styles.heroSub}>
                {t('onSite.arrived', {
                  village: visit.worksite.village,
                  time: formatTime(visit.serverArrivedAt ?? visit.arrivedAt),
                })}
              </Txt>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Txt style={styles.heroTimer}>{formatDuration(elapsed)}</Txt>
              <Txt style={styles.heroSub}>{t('onSite.onSite')}</Txt>
            </View>
          </View>
        </SafeAreaView>
      }
      footer={
        <Button
          title={t('onSite.submit')}
          variant="dark"
          icon="logout"
          loading={submitting}
          disabled={!formVisit && missingDescription}
          onPress={submitStatus}
        />
      }>
      {visit.queued ? <Banner toneName="neutral" icon="upload" body={t('sync.queuedNotice')} /> : null}
      {unverified ? (
        <Banner
          toneName="warn"
          icon="warning"
          body={t('onSite.needsReason', { reason: t(`reasons.${visit.unverifiedReason ?? 'location_failed'}`) })}
          onPress={serverId ? () => router.push({ pathname: '/exception', params: { visitId: serverId } }) : undefined}
        />
      ) : null}

      <VisitForms visit={visit} />

      {formVisit ? null : (
        <>
          <Txt variant="label">{t('onSite.status')}</Txt>
          <Txt style={styles.label}>{t('onSite.progress')}</Txt>
          <Choice
            options={(['on_schedule', 'minor_delay', 'stopped'] as const).map((value) => ({
              value,
              label: t(`onSite.progressOptions.${value}`),
            }))}
            value={progress}
            onChange={setProgress}
          />
          <Txt style={styles.label}>{t('onSite.issue')}</Txt>
          <Choice
            columns
            options={[
              { value: 'no', label: t('onSite.no') },
              { value: 'yes', label: t('onSite.yes') },
            ]}
            value={issue}
            onChange={setIssue}
          />
          {issue === 'yes' ? (
            <Field
              label={t('onSite.issueDescription')}
              hint={t('onSite.issueDescriptionHint')}
              multiline
              value={issueDescription}
              onChangeText={setIssueDescription}
            />
          ) : null}
          <Field label={t('onSite.note')} hint={t('common.optional')} multiline value={note} onChangeText={setNote} />
        </>
      )}
      <Banner toneName="warn" icon="clock" body={t('onSite.autoCloseNotice')} />
      {/* Wrong site (Brice, 5 Nov 2026): cancel before check-out, with a reason. */}
      <Button title={t('onSite.cancel')} variant="link" onPress={() => router.push('/cancel-visit')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: colors.primary, padding: space.lg, gap: space.sm },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  heroLabel: { color: '#FFFFFF', fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase' },
  heroRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md },
  heroTitle: { color: '#FFFFFF', fontSize: 24, lineHeight: 30, fontWeight: '700' },
  heroSub: { color: '#CFE3E0', fontSize: 15 },
  heroTimer: { color: '#FFFFFF', fontSize: 26, lineHeight: 34, fontWeight: '700' },
  label: { fontWeight: '700' },
});
