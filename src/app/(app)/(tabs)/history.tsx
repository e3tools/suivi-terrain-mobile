import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { VisitPhoto } from '@/components/visit-photo';
import { VisitStatePill } from '@/components/visit-state-pill';
import { Banner, Button, Header, Pill, Screen, Txt } from '@/components/ui';
import { formatDate, formatDuration, formatTime, t } from '@/i18n';
import { api, type Visit, type VisitPage, type Worksite } from '@/lib/api';
import { colors, MIN_TOUCH, radius, space } from '@/theme/tokens';

const PAGE = 20;

/** "My visits": everything the user recorded, newest first, filterable by worksite. */
export default function HistoryScreen() {
  const [worksites, setWorksites] = useState<Worksite[]>([]);
  const [filter, setFilter] = useState<string | undefined>(undefined);
  const [items, setItems] = useState<Visit[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const apply = useCallback((page: VisitPage, replace: boolean) => {
    setCount(page.count);
    setItems((prev) => (replace ? page.results : [...prev, ...page.results]));
    setError(false);
    setLoading(false);
  }, []);
  const fail = useCallback(() => {
    setError(true);
    setLoading(false);
  }, []);

  useEffect(() => {
    api.myWorksites().then(setWorksites).catch(() => undefined);
  }, []);

  useEffect(() => {
    let live = true;
    api
      .history(0, filter, PAGE)
      .then((page) => live && apply(page, true))
      .catch(() => live && fail());
    return () => {
      live = false;
    };
  }, [filter, apply, fail]);

  const changeFilter = (id: string | undefined) => {
    if (id === filter) return;
    setLoading(true);
    setItems([]);
    setFilter(id);
  };
  const loadMore = () => {
    setLoading(true);
    api.history(items.length, filter, PAGE).then((page) => apply(page, false)).catch(fail);
  };
  const retry = () => {
    setLoading(true);
    api.history(0, filter, PAGE).then((page) => apply(page, true)).catch(fail);
  };

  const chips = [{ id: undefined as string | undefined, name: t('history.all') }, ...worksites.map((w) => ({ id: w.id, name: w.name }))];

  return (
    <Screen tab scroll={false} header={<Header title={t('history.title')} subtitle={t('history.subtitle', { count })} back={false} />}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={{ flexGrow: 0 }}>
        {chips.map((c) => {
          const selected = c.id === filter;
          return (
            <Pressable
              key={c.id ?? 'all'}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => changeFilter(c.id)}
              style={[styles.chip, selected && styles.chipOn]}>
              <Txt style={[styles.chipText, selected && { color: '#FFFFFF' }]} numberOfLines={1}>
                {c.name}
              </Txt>
            </Pressable>
          );
        })}
      </ScrollView>
      {error ? <Banner toneName="warn" icon="alert" body={t('common.networkError')} onPress={retry} /> : null}
      <FlatList
        data={items}
        keyExtractor={(v) => v.id}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
        ListEmptyComponent={!loading && !error ? <Txt variant="small">{t('history.empty')}</Txt> : null}
        ListFooterComponent={
          loading ? (
            <ActivityIndicator style={{ marginTop: space.md }} />
          ) : items.length < count ? (
            <Button title={t('history.more')} variant="secondary" onPress={loadMore} />
          ) : null
        }
        renderItem={({ item }) => <HistoryRow visit={item} />}
      />
    </Screen>
  );
}

function HistoryRow({ visit }: { visit: Visit }) {
  const summary = [
    visit.time_on_site_s != null
      ? t('history.onSite', { duration: formatDuration(visit.time_on_site_s) })
      : visit.state === 'in_progress'
        ? t('history.inProgress')
        : t('history.noCheckout'),
    visit.status ? t(`onSite.progressOptions.${visit.status.works_progress}`) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/visit/[id]', params: { id: visit.id } })}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
      <VisitPhoto visitId={visit.id} hasPhoto={visit.has_photo} style={styles.thumb} compact />
      <View style={{ flex: 1, gap: 4 }}>
        <Txt style={styles.when}>
          {formatDate(visit.checked_in_at)} · {formatTime(visit.checked_in_at)}
        </Txt>
        <Txt style={styles.site} numberOfLines={2}>
          {visit.worksite.name}
        </Txt>
        <View style={styles.pills}>
          <VisitStatePill state={visit.state} />
          {visit.needs_reason ? <Pill toneName="warn" icon="warning" label={t('history.needsReason')} /> : null}
        </View>
        <Txt variant="small">{summary}</Txt>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chips: { gap: space.sm, paddingBottom: space.md },
  chip: {
    minHeight: MIN_TOUCH - 4,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    justifyContent: 'center',
    maxWidth: 220,
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 14, fontWeight: '600' },
  row: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  thumb: { width: 76, height: 76 },
  when: { fontWeight: '700' },
  site: { fontSize: 16, color: colors.primary, fontWeight: '600' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
});
