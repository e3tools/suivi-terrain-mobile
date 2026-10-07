import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ProfileHeader } from '@/components/home/profile-header';
import { useFocusRefresh, useVisitStatus } from '@/components/home/use-home-data';
import { TodayCard } from '@/components/home/today-card';
import { VisitBanners } from '@/components/home/visit-banners';
import { WorksiteRow } from '@/components/home/worksite-row';
import { Banner, Button, Card, Pill, SectionLabel, Txt, type Tone } from '@/components/ui';
import { formatDate, t } from '@/i18n';
import { api, type Quota, type QuotaStatus, type User, type Worksite } from '@/lib/api';
import { useCurrentVisit } from '@/lib/current-visit';
import { cached, myWorksitesCached, offlineOnly } from '@/lib/offline-cache';
import { colors, radius, space } from '@/theme/tokens';

const STATUS_TONE: Record<QuotaStatus, Tone> = { met: 'good', ok: 'good', at_risk: 'warn', failing: 'bad' };

function QuotaCard({ quota }: { quota: Quota }) {
  const toneName = STATUS_TONE[quota.status];
  const accent = { met: colors.good, ok: colors.good, at_risk: colors.warn, failing: colors.bad }[quota.status];
  if (quota.kind === 'regional') {
    const visited = Math.min(quota.visits_in_window, 1);
    return (
      <Card style={[styles.quota, { borderLeftColor: accent }]}>
        <View style={styles.rowBetween}>
          <Txt variant="label">{t('specialist.fortnight')}</Txt>
          <Pill
            toneName={toneName}
            icon={quota.status === 'failing' ? 'alert' : 'clock'}
            label={quota.days_left > 0 ? t('specialist.daysLeft', { count: quota.days_left }) : t('specialist.overdue')}
          />
        </View>
        <View style={styles.bigRow}>
          <Txt variant="big">{visited}</Txt>
          <Txt style={styles.bigText}>{t('specialist.ofRequired')}</Txt>
        </View>
        <View style={styles.track}>
          <View style={[styles.bar, { width: `${visited * 100}%`, backgroundColor: accent }]} />
        </View>
        <Txt variant="small">
          {t('specialist.windowNote', {
            last: quota.last_verified_on ? formatDate(quota.last_verified_on) : t('specialist.noVisitYet'),
            due: formatDate(quota.due_by),
            met: quota.history_met,
            missed: quota.history_missed,
          })}
        </Txt>
      </Card>
    );
  }
  const ratio = Math.min(quota.longest_mission_days / 5, 1);
  return (
    <Card style={[styles.quota, { borderLeftColor: accent }]}>
      <View style={styles.rowBetween}>
        <Txt variant="label">{t('specialist.month')}</Txt>
        <Pill toneName={toneName} icon={quota.status === 'met' ? 'check' : 'clock'} label={t(`specialist.status.${quota.status}`)} />
      </View>
      <View style={styles.bigRow}>
        <Txt variant="big">{quota.longest_mission_days}</Txt>
        <Txt style={styles.bigText}>{t('specialist.missionProgress')}</Txt>
      </View>
      <View style={styles.track}>
        <View style={[styles.bar, { width: `${Math.max(ratio, 0.03) * 100}%`, backgroundColor: accent }]} />
      </View>
      <Txt variant="small">
        {quota.status === 'met'
          ? t('specialist.missionMet')
          : t('specialist.missionNote', {
              fieldDays: quota.field_days_in_month,
              remaining: quota.remaining_working_days,
            })}
      </Txt>
    </Card>
  );
}

export function SpecialistHome({ user }: { user: User }) {
  const current = useCurrentVisit();
  const [quota, setQuota] = useState<Quota | null>(null);
  const [worksites, setWorksites] = useState<Worksite[]>([]);
  const [offline, setOffline] = useState(false);
  const { needingReason, recent, refresh } = useVisitStatus();

  const load = useCallback(async () => {
    // Worksites and the counter come from the phone's last copy when there is no signal (field test, Cotonou).
    const sites = await myWorksitesCached().catch(() => null);
    if (sites) setWorksites(sites.data);
    // Offline, the visit list keeps its last state; only other errors fail the screen.
    const [q, refreshed] = await Promise.all([cached('quota', () => api.quota()), refresh().then(() => true, offlineOnly)]);
    setQuota(q.data);
    setOffline(!!sites?.offline || q.offline || !refreshed);
  }, [refresh]);
  const { loading, error, reload } = useFocusRefresh(load);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ProfileHeader user={user} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} />}>
        {error ? <Banner toneName="warn" icon="alert" body={t('common.networkError')} onPress={reload} /> : null}
        {offline && !error ? <Banner toneName="neutral" icon="info" body={t('home.offline')} onPress={reload} /> : null}
        <VisitBanners current={current} needingReason={needingReason} />
        {loading && !quota ? <ActivityIndicator /> : null}
        {/* Quota first, not a task list (UX flows). */}
        {quota ? <QuotaCard quota={quota} /> : null}
        <TodayCard visits={recent} />
        <Banner toneName="primary" icon="info" body={t('specialist.unannounced')} />

        <SectionLabel>{t('specialist.leastRecent')}</SectionLabel>
        {/* A ranking, never an assignment: rows are not actionable (R3). */}
        <View style={styles.list}>
          {worksites.slice(0, 15).map((worksite, index) => (
            <View key={worksite.id} style={index > 0 && styles.divider}>
              <WorksiteRow worksite={worksite} showVillageInTitle />
            </View>
          ))}
        </View>
      </ScrollView>
      <View style={styles.footer}>
        {current ? (
          <Button title={t('home.openVisitTitle', { worksite: current.worksite.name })} icon="clock" onPress={() => router.push('/on-site')} />
        ) : (
          <Button title={t('home.checkIn')} icon="pin" onPress={() => router.push('/nearby')} />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { padding: space.lg, gap: space.lg, paddingBottom: space.xxl },
  quota: { borderLeftWidth: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  bigRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, flexWrap: 'wrap' },
  bigText: { fontSize: 18, color: colors.ink2, flexShrink: 1 },
  track: { height: 10, borderRadius: 5, backgroundColor: colors.muted, overflow: 'hidden' },
  bar: { height: 10, borderRadius: 5 },
  list: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space.lg,
  },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  footer: { padding: space.lg, paddingTop: space.sm },
});
