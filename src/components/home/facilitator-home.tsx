import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ProfileHeader } from '@/components/home/profile-header';
import { useFocusRefresh, useVisitStatus } from '@/components/home/use-home-data';
import { TodayCard } from '@/components/home/today-card';
import { VisitBanners } from '@/components/home/visit-banners';
import { WorksiteRow } from '@/components/home/worksite-row';
import { Banner, Button, Card, SectionLabel, Txt } from '@/components/ui';
import { formatDate, t } from '@/i18n';
import { api, type Presence, type User, type Worksite } from '@/lib/api';
import { cached, myWorksitesCached, offlineOnly } from '@/lib/offline-cache';
import { arrivalParams } from '@/lib/check-in';
import { useCurrentVisit } from '@/lib/current-visit';
import { colors, radius, space } from '@/theme/tokens';

function PresenceCard({ presence, role }: { presence: Presence; role: string }) {
  const threshold = presence.threshold_days ?? 10;
  const ratio = Math.min(presence.days_since / threshold, 1);
  const barColor = presence.flagged ? colors.bad : ratio > 0.5 ? colors.warn : colors.good;
  return (
    <Card>
      <Txt variant="label">{t('home.presenceTitle')}</Txt>
      {/* The threshold is shown so the person can judge whether a flag is fair (Story 2.1). */}
      <View style={styles.presenceRow}>
        <Txt variant="big">{presence.days_since}</Txt>
        <Txt style={styles.presenceText}>
          {t('home.daysUnit', { count: presence.days_since })} ·{' '}
          {t('home.presenceThreshold', { role: t(`roles.${role}`), days: threshold })}
        </Txt>
      </View>
      <View style={styles.track} accessibilityRole="progressbar">
        <View style={[styles.bar, { width: `${Math.max(ratio, 0.04) * 100}%`, backgroundColor: barColor }]} />
      </View>
      {presence.paused && presence.paused_until ? (
        <Txt variant="small">{t('home.presencePaused', { date: formatDate(presence.paused_until) })}</Txt>
      ) : null}
      <Txt variant="small">{t('home.presence4w', { count: presence.verified_last_4_weeks })}</Txt>
    </Card>
  );
}

export function FacilitatorHome({ user }: { user: User }) {
  const current = useCurrentVisit();
  const [presence, setPresence] = useState<Presence | null>(null);
  const [worksites, setWorksites] = useState<Worksite[]>([]);
  const [offline, setOffline] = useState(false);
  const { needingReason, recent, refresh } = useVisitStatus();

  const load = useCallback(async () => {
    // Worksites and the counter come from the phone's last copy when there is no signal (field test, Cotonou).
    const sites = await myWorksitesCached().catch(() => null);
    if (sites) setWorksites(sites.data);
    // Offline, the visit list keeps its last state; only other errors fail the screen.
    const [p, refreshed] = await Promise.all([cached('presence', () => api.presence()), refresh().then(() => true, offlineOnly)]);
    setPresence(p.data);
    setOffline(!!sites?.offline || p.offline || !refreshed);
  }, [refresh]);
  const { loading, error, reload } = useFocusRefresh(load);

  const startVisit = (worksite: Worksite) =>
    router.push({
      pathname: '/arrival',
      params: arrivalParams(worksite),
    });

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ProfileHeader user={user} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} />}>
        {error ? <Banner toneName="warn" icon="alert" body={t('common.networkError')} onPress={reload} /> : null}
        {offline && !error ? <Banner toneName="neutral" icon="info" body={t('home.offline')} onPress={reload} /> : null}
        <VisitBanners current={current} needingReason={needingReason} />
        {loading && !presence ? <ActivityIndicator /> : null}
        {presence ? <PresenceCard presence={presence} role={user.role} /> : null}
        <TodayCard visits={recent} />

        <SectionLabel right={t('home.oldestFirst')}>{t('home.myWorksites')}</SectionLabel>
        <View style={styles.list}>
          {worksites.length === 0 && !loading ? <Txt variant="small">{t('home.noWorksites')}</Txt> : null}
          {worksites.map((worksite, index) => (
            <View key={worksite.id} style={index > 0 && styles.divider}>
              <WorksiteRow
                worksite={worksite}
                threshold={presence?.threshold_days ?? 10}
                onPress={current ? undefined : () => startVisit(worksite)}
              />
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
  presenceRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, flexWrap: 'wrap' },
  presenceText: { fontSize: 18, color: colors.ink2, flexShrink: 1 },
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
