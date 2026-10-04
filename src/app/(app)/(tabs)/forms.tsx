import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { SyncCard } from '@/components/forms/sync-card';
import { Icon } from '@/components/icon';
import { Header, Screen, SectionLabel, Txt } from '@/components/ui';
import { t } from '@/i18n';
import { useForms } from '@/lib/forms/store';
import { colors, radius, space } from '@/theme/tokens';

function Row({ title, subtitle, color, onPress }: { title: string; subtitle?: string; color?: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
      <View style={[styles.swatch, { backgroundColor: color ?? colors.primary }]} />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt style={{ fontWeight: '700' }}>{title}</Txt>
        {subtitle ? <Txt variant="small">{subtitle}</Txt> : null}
      </View>
      <Icon name="chevronRight" color={colors.ink2} />
    </Pressable>
  );
}

/** The forms home: what the agent tracks (record types) and stand-alone forms. Works offline. */
export default function FormsHome() {
  const catalog = useForms((s) => s.catalog);
  const records = useForms((s) => s.records);
  const responses = useForms((s) => s.responses);
  const lastSync = useForms((s) => s.meta.lastSyncAt);

  const counts = new Map<number, number>();
  Object.values(records).forEach((r) => counts.set(r.trackable_object_id, (counts.get(r.trackable_object_id) ?? 0) + 1));
  const standalone = catalog.followUpEvents.filter((e) => e.standalone);
  const standaloneCounts = new Map<number, number>();
  Object.values(responses)
    .filter((r) => r.record_key === null)
    .forEach((r) => standaloneCounts.set(r.follow_up_event_id, (standaloneCounts.get(r.follow_up_event_id) ?? 0) + 1));
  const empty = catalog.trackableObjects.length === 0 && standalone.length === 0;

  return (
    <Screen tab header={<Header title={t('forms.title')} back={false} />}>
      <SyncCard />
      {empty ? <Txt variant="small">{lastSync ? t('forms.nothing') : t('forms.firstSync')}</Txt> : null}

      {catalog.trackableObjects.length ? <SectionLabel>{t('forms.recordTypes')}</SectionLabel> : null}
      <View style={styles.list}>
        {catalog.trackableObjects.map((type, index) => (
          <View key={type.id} style={index > 0 && styles.divider}>
            <Row
              title={type.name}
              subtitle={t('forms.recordsCount', { count: counts.get(type.id) ?? 0 })}
              color={type.color}
              onPress={() => router.push({ pathname: '/forms/type/[id]', params: { id: String(type.id) } })}
            />
          </View>
        ))}
      </View>

      {standalone.length ? <SectionLabel>{t('forms.standalone')}</SectionLabel> : null}
      <View style={styles.list}>
        {standalone.map((event, index) => (
          <View key={event.id} style={index > 0 && styles.divider}>
            <Row
              title={event.name}
              subtitle={t('forms.responsesCount', { count: standaloneCounts.get(event.id) ?? 0 })}
              onPress={() =>
                router.push({ pathname: '/forms/fill', params: { kind: 'response', template: String(event.id) } })
              }
            />
          </View>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, paddingHorizontal: space.lg },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingVertical: space.md },
  swatch: { width: 10, height: 36, borderRadius: 5 },
});
