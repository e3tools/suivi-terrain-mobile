import { Redirect, router } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useFocusRefresh } from '@/components/home/use-home-data';
import { Icon } from '@/components/icon';
import { Banner, Button, Card, Header, Pill, SectionLabel, tone, Txt, type Tone } from '@/components/ui';
import { formatDate, formatDays, formatDuration, t } from '@/i18n';
import {
  canConfirmPositions,
  canSupervise,
  decisionError,
  evidenceText,
  failureText,
  formatDateTime,
  isMock,
  reasonText,
  supervision,
  type Resolution,
  type SupervisedVisit,
  type TeamPresence,
  type TeamRow,
} from '@/lib/supervision';
import { useAuth } from '@/providers/auth-provider';
import { colors, radius, space } from '@/theme/tokens';

/**
 * The supervisor's section (SC): what the web dashboard's Supervision page shows.
 * Figures first, then what waits for a decision, then the team.
 */
export default function SupervisionScreen() {
  const { user } = useAuth();
  const [team, setTeam] = useState<TeamPresence | null>(null);
  const [queue, setQueue] = useState<SupervisedVisit[] | null>(null);
  // Visits decided here stay off the list whatever a reload answers (a proxy once served old lists).
  const [decided, setDecided] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const [nextTeam, nextQueue] = await Promise.all([supervision.team(), supervision.reviewQueue()]);
    setTeam(nextTeam);
    setQueue(nextQueue);
  }, []);
  const { loading, error, reload } = useFocusRefresh(load);

  if (!canSupervise(user?.role)) return <Redirect href="/" />;

  const pull = () => {
    setRefreshing(true);
    reload().finally(() => setRefreshing(false));
  };
  const onResolved = (id: string, resolution: Resolution) => {
    setDecided((ids) => [...ids, id]);
    setNotice(t(resolution === 'verified' ? 'supervision.review.resolvedVerified' : 'supervision.review.resolvedMissed'));
    reload();
  };

  const waiting = (queue ?? []).filter((v) => !decided.includes(v.id));
  const stats = team?.stats;
  const positions = stats?.pending_positions;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <Header
        title={t('supervision.title')}
        subtitle={team ? t('supervision.subtitle', { count: team.rows.length }) : undefined}
        back={false}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} />}>
        {error ? <Banner toneName="warn" icon="alert" body={t('supervision.onlineOnly')} onPress={reload} /> : null}
        {loading && !team ? <ActivityIndicator /> : null}
        {notice ? <Banner toneName="good" icon="check" body={notice} /> : null}

        {stats ? (
          <View style={styles.tiles}>
            <Tile toneName={stats.over_threshold > 0 ? 'bad' : 'good'} value={stats.over_threshold} label={t('supervision.stat.over')} />
            <Tile toneName={waiting.length > 0 ? 'warn' : 'good'} value={waiting.length} label={t('supervision.stat.review')} />
            <Tile
              toneName="primary"
              value={stats.worksites_visited_7d}
              label={t('supervision.stat.visited')}
              sub={t('supervision.stat.visitedOf', { count: stats.active_worksites })}
            />
            <Tile toneName="neutral" value={stats.paused} label={t('supervision.stat.paused')} />
          </View>
        ) : null}

        {positions !== undefined ? (
          <Banner
            toneName={positions > 0 ? 'warn' : 'good'}
            icon="pin"
            title={`${positions} · ${t('supervision.stat.positions')}`}
            body={t(canConfirmPositions(user?.role) ? 'supervision.positions.open' : 'supervision.positions.viewOnly')}
            onPress={canConfirmPositions(user?.role) ? () => router.push('/supervision/positions') : undefined}
          />
        ) : null}

        {queue ? (
          <View style={styles.section}>
            <SectionLabel right={String(waiting.length)}>{t('supervision.review.title')}</SectionLabel>
            {waiting.length === 0 ? <Txt variant="small">{t('supervision.review.empty')}</Txt> : null}
            {waiting.map((v) => (
              <ReviewCard key={v.id} visit={v} onResolved={onResolved} />
            ))}
            <Txt variant="small">{t('supervision.review.footer')}</Txt>
          </View>
        ) : null}

        {team ? (
          <View style={styles.section}>
            <SectionLabel right={String(team.rows.length)}>{t('supervision.team.title')}</SectionLabel>
            {team.rows.length === 0 ? <Txt variant="small">{t('supervision.team.empty')}</Txt> : null}
            {team.rows.map((row) => (
              <TeamCard key={row.user_id} row={row} />
            ))}
            <Txt variant="small">{t('supervision.team.pausedNote')}</Txt>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function Tile({ toneName, value, label, sub }: { toneName: Tone; value: number; label: string; sub?: string }) {
  const c = tone(toneName);
  return (
    <View style={[styles.tile, { borderColor: c.border, backgroundColor: c.bg }]}>
      <Txt style={[styles.tileValue, { color: c.fg }]}>{value}</Txt>
      <Txt style={styles.tileLabel}>{label}</Txt>
      {sub ? <Txt variant="small">{sub}</Txt> : null}
    </View>
  );
}

/** BR-10: one visit waiting for a human decision. A simulated position always opens the case. */
function ReviewCard({
  visit: v,
  onResolved,
}: {
  visit: SupervisedVisit;
  onResolved: (id: string, resolution: Resolution) => void;
}) {
  const [busy, setBusy] = useState<Resolution | null>(null);
  const [error, setError] = useState('');
  const mock = isMock(v);
  const evidence = mock ? null : evidenceText(v);
  const open = () => router.push({ pathname: '/supervision/visit/[id]', params: { id: v.id } });

  const resolve = async (resolution: Resolution) => {
    setBusy(resolution);
    setError('');
    try {
      await supervision.resolve(v.id, resolution);
      onResolved(v.id, resolution);
    } catch (err) {
      setError(decisionError(err));
    } finally {
      setBusy(null);
    }
  };
  // A slip of the thumb must not turn a visit into a missed one: ask once before that decision.
  const askMissed = () =>
    Alert.alert(
      t('supervision.review.missedConfirmTitle'),
      t('supervision.review.missedConfirmBody', { name: v.user.full_name, site: v.worksite.name }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('supervision.review.missed'), style: 'destructive', onPress: () => void resolve('missed') },
      ],
    );

  const c = tone(mock ? 'bad' : 'warn');
  return (
    <Card style={{ borderLeftWidth: 4, borderLeftColor: c.fg }}>
      <Pressable accessibilityRole="button" onPress={open} style={{ gap: 4 }}>
        <Txt style={styles.name}>
          {v.user.full_name} <Txt variant="small">· {t(`roles.${v.user.role}`)}</Txt>
        </Txt>
        <Txt>
          {v.worksite.name} · {v.worksite.village.name}
        </Txt>
        <Txt variant="small">{t('supervision.review.checkedIn', { date: formatDateTime(v.checked_in_at) })}</Txt>
        <View style={styles.failure}>
          <Icon name={mock ? 'warning' : 'alert'} size={16} color={c.fg} />
          <Txt style={{ flex: 1, color: c.fg }}>
            {failureText(v)}
            {!mock ? ` ${reasonText(v)}` : ''}
            {evidence ? ` ${evidence}` : ''}
          </Txt>
        </View>
        {mock ? (
          <Txt style={{ fontWeight: '600' }}>
            {t('supervision.device.label', { weight: t(`supervision.device.${v.user.device_class}`) })}
          </Txt>
        ) : null}
        {v.queued_submission && v.client_captured_at ? (
          <Txt variant="small">
            {t('supervision.review.queued', {
              captured: formatDateTime(v.client_captured_at),
              received: formatDateTime(v.checked_in_at),
            })}
          </Txt>
        ) : null}
      </Pressable>
      {error ? <Txt style={{ color: colors.bad, fontWeight: '600' }}>{error}</Txt> : null}
      {mock ? (
        <Button title={t('supervision.review.open')} variant="secondary" onPress={open} />
      ) : (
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
      )}
    </Card>
  );
}

function TeamCard({ row: r }: { row: TeamRow }) {
  const last = r.last_verified_on
    ? t('supervision.team.ago', { days: formatDays(r.days_since) })
    : t('supervision.team.never');
  const facts = [
    t('supervision.team.fourWeeks', { count: r.verified_last_4_weeks }),
    t('supervision.team.worksites', { x: r.worksites_visited, y: r.worksites_assigned }),
    r.median_time_on_site_s != null
      ? t('supervision.team.onSite', { duration: formatDuration(r.median_time_on_site_s) })
      : null,
    r.short_visits_4w > 0 ? t('supervision.team.shortVisits', { count: r.short_visits_4w }) : null,
  ].filter(Boolean);
  return (
    <Card style={r.paused ? { opacity: 0.75 } : undefined}>
      <View style={styles.rowBetween}>
        <Txt style={[styles.name, { flex: 1 }]}>
          {r.full_name} <Txt variant="small">· {t(`roles.${r.role}`)}</Txt>
        </Txt>
        <StatusPill row={r} />
      </View>
      <Txt style={r.flagged ? { color: colors.bad, fontWeight: '600' } : undefined}>
        {t('supervision.team.lastVerified', { value: last })}
      </Txt>
      <Txt variant="small">{facts.join(' · ')}</Txt>
    </Card>
  );
}

function StatusPill({ row }: { row: TeamRow }) {
  switch (row.status) {
    case 'over_threshold':
      return <Pill toneName="bad" icon="warning" label={t('supervision.team.status.over_threshold')} />;
    case 'unverified':
      return <Pill toneName="warn" icon="alert" label={t('supervision.team.status.unverified', { count: row.awaiting_review })} />;
    case 'paused':
      return (
        <Pill
          toneName="neutral"
          icon="pause"
          label={
            row.paused_until
              ? t('supervision.team.status.paused', { date: formatDate(row.paused_until) })
              : t('supervision.team.status.pausedNoDate')
          }
        />
      );
    default:
      return <Pill toneName="good" icon="check" label={t('supervision.team.status.on_track')} />;
  }
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { padding: space.lg, gap: space.lg, paddingBottom: space.xxl },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  tile: { flexGrow: 1, flexBasis: '45%', borderWidth: 1, borderRadius: radius.lg, padding: space.md, gap: 2 },
  tileValue: { fontSize: 28, fontWeight: '800' },
  tileLabel: { fontWeight: '600' },
  section: { gap: space.md },
  name: { fontSize: 16, fontWeight: '700' },
  failure: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start', marginTop: 2 },
  actions: { flexDirection: 'row', gap: space.sm },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
});
