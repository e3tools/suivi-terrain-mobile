import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Card, Txt } from '@/components/ui';
import { VisitStatePill } from '@/components/visit-state-pill';
import { formatTime, t } from '@/i18n';
import type { Visit } from '@/lib/api';
import { colors, MIN_TOUCH, space } from '@/theme/tokens';

function isToday(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
}

/** What the person already did today, so nobody wonders whether a site was done. */
export function TodayCard({ visits }: { visits: Visit[] }) {
  const today = visits.filter((v) => isToday(v.checked_in_at));
  return (
    <Card>
      <View style={styles.head}>
        <Txt variant="label">{t('today.title')}</Txt>
        <Pressable accessibilityRole="button" onPress={() => router.push('/history')} style={styles.link}>
          <Txt style={styles.linkText}>{t('today.allHistory')}</Txt>
          <Icon name="chevronRight" size={16} color={colors.primary} />
        </Pressable>
      </View>
      {today.length === 0 ? (
        <Txt variant="small">{t('today.none')}</Txt>
      ) : (
        today.map((v) => (
          <Pressable
            key={v.id}
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/visit/[id]', params: { id: v.id } })}
            style={styles.row}>
            <Txt style={styles.time}>{formatTime(v.checked_in_at)}</Txt>
            <Txt style={styles.site} numberOfLines={1}>
              {v.worksite.name}
            </Txt>
            <VisitStatePill state={v.state} />
          </Pressable>
        ))
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  link: { flexDirection: 'row', alignItems: 'center', minHeight: MIN_TOUCH, gap: 2 },
  linkText: { color: colors.primary, fontWeight: '600', fontSize: 15 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: MIN_TOUCH },
  time: { fontWeight: '700', width: 52 },
  site: { flex: 1 },
});
