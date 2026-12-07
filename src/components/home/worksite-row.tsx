import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Pill, Txt } from '@/components/ui';
import { formatDate, formatDays, formatTime, t } from '@/i18n';
import { placeLabel, type Worksite } from '@/lib/api';
import { colors, space } from '@/theme/tokens';

/** Staleness dot is decoration; the words "last visit N days ago" carry the meaning. */
function dotColor(days: number | null, threshold: number) {
  if (days === null || days > threshold) return colors.bad;
  if (days > threshold / 2) return colors.warn;
  return colors.good;
}

export function WorksiteRow({
  worksite,
  threshold = 10,
  onPress,
  showVillageInTitle = false,
}: {
  worksite: Worksite;
  threshold?: number;
  onPress?: () => void;
  showVillageInTitle?: boolean;
}) {
  const days = worksite.days_since_last_visit;
  const visitedToday = worksite.my_visits_today > 0 && worksite.my_last_visit_at;
  // A second line only when my latest visit here did not end verified (unverified,
  // missed or still in progress); otherwise the first line already says it all.
  const mine =
    worksite.my_last_visit_at && worksite.my_last_visit_state !== 'verified'
      ? t('home.myLastVisit', {
          date: formatDate(worksite.my_last_visit_at),
          state: t(`visitState.${worksite.my_last_visit_state ?? 'verified'}`),
        })
      : null;
  const when =
    days === null
      ? t('common.never')
      : days === 0
        ? t('home.visitedToday')
        : `${t('home.lastVisit', { days: formatDays(days) })} (${formatDate(worksite.last_verified_on!)})`;
  const place = placeLabel(worksite);
  const title = showVillageInTitle ? `${worksite.name}, ${place}` : worksite.name;
  const content = (
    <View style={styles.row}>
      {onPress ? <View style={[styles.dot, { backgroundColor: dotColor(days, threshold) }]} /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Txt style={[styles.name, onPress && { color: colors.primary }]}>{title}</Txt>
        {visitedToday ? (
          <Pill
            toneName={worksite.my_last_visit_state === 'verified' ? 'good' : 'primary'}
            icon="check"
            label={t('home.visitedTodayAt', { time: formatTime(worksite.my_last_visit_at!) })}
          />
        ) : null}
        <Txt variant="small">
          {showVillageInTitle
            ? days === null
              ? t('common.never')
              : days === 0
                ? t('home.visitedToday')
                : t('specialist.lastVisitAgo', { days: formatDays(days) })
            : visitedToday
              ? place
              : `${place} · ${when}`}
        </Txt>
        {!visitedToday && mine && !showVillageInTitle ? <Txt variant="small">{mine}</Txt> : null}
      </View>
      {worksite.is_high_risk ? <Pill toneName="bad" icon="warning" label={t('home.highRisk')} /> : null}
      {onPress && !worksite.is_high_risk ? <Icon name="chevronRight" size={18} color={colors.ink2} /> : null}
    </View>
  );
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => pressed && { opacity: 0.7 }}>
      {content}
    </Pressable>
  ) : (
    content
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    minHeight: 64,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  name: { fontSize: 17, fontWeight: '700' },
});
