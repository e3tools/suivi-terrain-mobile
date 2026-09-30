import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { RecordStatus } from '@/components/forms/record-status';
import { Button, Header, Screen, SectionLabel, Txt } from '@/components/ui';
import { formatDate, t } from '@/i18n';
import { recordLabel } from '@/lib/forms/queries';
import { getState, useForms } from '@/lib/forms/store';
import type { LocalRecord } from '@/lib/forms/types';
import { colors, radius, space } from '@/theme/tokens';

function RecordRow({ record }: { record: LocalRecord }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/forms/record/[key]', params: { key: record.key } })}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
      <View style={{ flex: 1, gap: 4 }}>
        <Txt style={{ fontWeight: '700' }}>{recordLabel(record, getState())}</Txt>
        <Txt variant="small">{formatDate(record.created_at)}</Txt>
        <RecordStatus doc={record} />
      </View>
      <Icon name="chevronRight" color={colors.ink2} />
    </Pressable>
  );
}

/** The records of one type: mine first, then the others the agent may see. */
export default function RecordTypeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const typeId = Number(id);
  const type = useForms((s) => s.catalog.trackableObjects.find((t) => t.id === typeId));
  const records = useForms((s) => s.records);
  const [query, setQuery] = useState('');

  const all = Object.values(records)
    .filter((r) => r.trackable_object_id === typeId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const q = query.trim().toLowerCase();
  const shown = q ? all.filter((r) => recordLabel(r, getState()).toLowerCase().includes(q)) : all;
  const mine = shown.filter((r) => r.created_by_me);
  const others = shown.filter((r) => !r.created_by_me);

  return (
    <Screen
      header={<Header title={type?.name ?? t('forms.title')} subtitle={type?.description || undefined} />}
      footer={
        type?.can_create ? (
          <Button
            title={t('forms.newRecord')}
            icon="check"
            onPress={() => router.push({ pathname: '/forms/fill', params: { kind: 'record', template: String(typeId) } })}
          />
        ) : undefined
      }>
      {all.length > 6 ? (
        <TextInput placeholder={t('forms.search')} placeholderTextColor={colors.ink2} value={query} onChangeText={setQuery} style={styles.search} />
      ) : null}
      {all.length === 0 ? <Txt variant="small">{t('forms.noRecords')}</Txt> : null}
      {[
        { label: t('forms.mine'), items: mine },
        { label: t('forms.others'), items: others },
      ].map(({ label, items }) =>
        items.length ? (
          <View key={label} style={{ gap: space.sm }}>
            <SectionLabel right={String(items.length)}>{label}</SectionLabel>
            <View style={styles.list}>
              {items.map((record, index) => (
                <View key={record.key} style={index > 0 && styles.divider}>
                  <RecordRow record={record} />
                </View>
              ))}
            </View>
          </View>
        ) : null,
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, paddingHorizontal: space.lg },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingVertical: space.md },
  search: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    fontSize: 16,
    color: colors.ink,
  },
});
