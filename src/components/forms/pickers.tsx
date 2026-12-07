import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Button, Txt } from '@/components/ui';
import { t } from '@/i18n';
import type { Unit } from '@/lib/forms/types';
import { colors, MIN_TOUCH, radius, space } from '@/theme/tokens';

type Option = { value: string; label: string; detail?: string };

/** Full-screen list with search, for long choice lists and record pickers. */
export function OptionsModal({
  visible,
  title,
  options,
  selected,
  onSelect,
  onClose,
  empty,
}: {
  visible: boolean;
  title: string;
  options: Option[];
  selected: string | null;
  onSelect: (value: string) => void;
  onClose: () => void;
  empty?: string;
}) {
  const [query, setQuery] = useState('');
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
  }, [options, query]);
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.modal} edges={['top', 'bottom']}>
        <View style={styles.modalHeader}>
          <Txt variant="heading" style={{ flex: 1 }}>
            {title}
          </Txt>
          <Button title={t('forms.close')} variant="link" onPress={onClose} />
        </View>
        {options.length > 8 ? (
          <TextInput
            placeholder={t('forms.search')}
            placeholderTextColor={colors.ink2}
            value={query}
            onChangeText={setQuery}
            style={styles.search}
          />
        ) : null}
        <FlatList
          data={shown}
          keyExtractor={(o) => o.value}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={{ paddingBottom: space.xxl }}
          ListEmptyComponent={<Txt variant="small" style={{ padding: space.lg }}>{empty ?? ''}</Txt>}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: item.value === selected }}
              onPress={() => {
                onSelect(item.value);
                onClose();
              }}
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
              <View style={{ flex: 1 }}>
                <Txt>{item.label}</Txt>
                {item.detail ? <Txt variant="small">{item.detail}</Txt> : null}
              </View>
              {item.value === selected ? <Icon name="check" color={colors.primary} /> : null}
            </Pressable>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}

/** Walk the administrative tree from the top (or from the allowed units) and pick one place. */
export function UnitPicker({
  visible,
  units,
  allowedIds,
  maxOrder,
  minOrder = null,
  selected,
  onSelect,
  onClose,
}: {
  visible: boolean;
  units: Unit[];
  /** When set, only these units can be chosen (restricted to the agent's own units). */
  allowedIds: Set<number> | null;
  maxOrder: number | null;
  /** Only units at least this deep can be chosen (e.g. a village, not its region); shallower ones are only browsed. */
  minOrder?: number | null;
  selected: number | null;
  onSelect: (id: number) => void;
  onClose: () => void;
}) {
  const byId = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const usable = (u: Unit) =>
    (minOrder === null || u.level_order >= minOrder) &&
    (allowedIds ? allowedIds.has(u.id) : maxOrder === null || u.level_order <= maxOrder);
  const [parent, setParent] = useState<number | null>(null);
  // Units worth showing: the ones that can be chosen and the path down to them. A département or
  // commune with no village the agent may choose is hidden at every level (Brice, 4 Dec 2026).
  const shown = useMemo(() => {
    const ids = new Set<number>();
    for (const u of units) {
      const ok =
        (minOrder === null || u.level_order >= minOrder) &&
        (allowedIds ? allowedIds.has(u.id) : maxOrder === null || u.level_order <= maxOrder);
      if (!ok) continue;
      let at: Unit | undefined = u;
      while (at && !ids.has(at.id)) {
        ids.add(at.id);
        at = at.parent_id ? byId.get(at.parent_id) : undefined;
      }
    }
    return ids;
  }, [units, byId, allowedIds, maxOrder, minOrder]);

  // Top of the tree: units whose parent is unknown here (roots, or the top of the allowed subtree).
  const children = units
    .filter((u) => (parent === null ? !u.parent_id || !byId.has(u.parent_id) : u.parent_id === parent))
    .filter((u) => shown.has(u.id));
  const current = parent === null ? null : byId.get(parent);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.modal} edges={['top', 'bottom']}>
        <View style={styles.modalHeader}>
          <Txt variant="heading" style={{ flex: 1 }}>
            {current ? `${current.level} · ${current.name}` : t('forms.unitTitle')}
          </Txt>
          <Button title={t('forms.close')} variant="link" onPress={onClose} />
        </View>
        <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
          {current ? (
            <Button title={t('forms.unitUp')} variant="secondary" icon="chevronLeft" onPress={() => setParent(current.parent_id && byId.has(current.parent_id) ? current.parent_id : null)} />
          ) : null}
          {current && usable(current) ? (
            <Button
              title={t('forms.unitSelect', { name: current.name })}
              onPress={() => {
                onSelect(current.id);
                onClose();
              }}
            />
          ) : null}
        </View>
        <FlatList
          data={children}
          keyExtractor={(u) => String(u.id)}
          contentContainerStyle={{ paddingBottom: space.xxl }}
          renderItem={({ item }) => {
            const hasChildren = units.some((c) => c.parent_id === item.id && shown.has(c.id));
            return (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  if (hasChildren) setParent(item.id);
                  else if (usable(item)) {
                    onSelect(item.id);
                    onClose();
                  }
                }}
                style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
                <View style={{ flex: 1 }}>
                  <Txt>{item.name}</Txt>
                  <Txt variant="small">{item.level}</Txt>
                </View>
                {item.id === selected ? <Icon name="check" color={colors.primary} /> : null}
                {hasChildren ? <Icon name="chevronRight" color={colors.ink2} /> : null}
              </Pressable>
            );
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modal: { flex: 1, backgroundColor: colors.page },
  modalHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: space.sm },
  search: {
    marginHorizontal: space.lg,
    marginBottom: space.sm,
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    fontSize: 16,
    color: colors.ink,
  },
  row: {
    minHeight: MIN_TOUCH + 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
});
